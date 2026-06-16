const express = require('express');
const router = express.Router();
const db = require('../database');
const { generateId, authMiddleware } = require('./middleware');

router.use(authMiddleware);

router.post('/', async (req, res) => {
  try {
    const { credorUsername, valor, forma, observacao, despesaVinculadaId } = req.body;
    const devedorUsername = req.username;

    if (!credorUsername || !valor || !forma)
      return res.status(400).json({ error: 'Campos obrigatórios faltando.' });

    if (credorUsername === devedorUsername)
      return res.status(400).json({ error: 'Você não pode pagar a si mesmo.' });

    if (parseFloat(valor) <= 0)
      return res.status(400).json({ error: 'O valor deve ser maior que zero.' });

    const credor = await db.users.findOne({ username: credorUsername.toLowerCase() });
    if (!credor) return res.status(404).json({ error: 'Usuário credor não encontrado.' });

    const payment = {
      _id: generateId(),
      devedor_username: devedorUsername,
      credor_username: credorUsername.toLowerCase(),
      valor: parseFloat(valor),
      forma,
      observacao: observacao?.trim() || null,
      despesa_vinculada_id: despesaVinculadaId || null,
      status: 'pending_confirmation',
      data_criacao: new Date().toISOString(),
      data_confirmacao: null
    };

    await db.payments.insert(payment);

    await db.notifications.insert({
      _id: generateId(),
      to_username: credorUsername.toLowerCase(),
      message: `@${devedorUsername} registrou um pagamento de R$ ${parseFloat(valor).toFixed(2).replace('.', ',')} para você. Confirme o recebimento!`,
      type: 'payment_pending',
      ref_id: payment._id,
      read: false,
      created_at: new Date().toISOString()
    });

    res.status(201).json({ payment: { ...payment, id: payment._id } });
  } catch (error) {
    console.error('Create payment error:', error);
    res.status(500).json({ error: 'Erro ao registrar pagamento.' });
  }
});

router.get('/', async (req, res) => {
  try {
    const username = req.username;
    let payments = await db.payments.find({
      $or: [{ devedor_username: username }, { credor_username: username }]
    }).sort({ data_criacao: -1 });

    payments = await Promise.all(payments.map(async p => {
      const devedor = await db.users.findOne({ username: p.devedor_username });
      const credor = await db.users.findOne({ username: p.credor_username });
      return {
        ...p,
        id: p._id,
        devedor_name: devedor?.name || p.devedor_username,
        credor_name: credor?.name || p.credor_username
      };
    }));

    res.json({ payments });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar pagamentos.' });
  }
});

router.patch('/:id/confirm', async (req, res) => {
  try {
    const { confirmed } = req.body;
    const username = req.username;

    const payment = await db.payments.findOne({ _id: req.params.id });
    if (!payment) return res.status(404).json({ error: 'Pagamento não encontrado.' });
    if (payment.credor_username !== username)
      return res.status(403).json({ error: 'Apenas o credor pode confirmar.' });
    if (payment.status !== 'pending_confirmation')
      return res.status(400).json({ error: 'Pagamento já processado.' });

    const now = new Date().toISOString();
    await db.payments.update(
      { _id: req.params.id },
      { $set: { status: confirmed ? 'confirmed' : 'rejected', data_confirmacao: now } }
    );

    if (confirmed) {
      await applyPaymentToExpenses(payment);
      await db.notifications.insert({
        _id: generateId(),
        to_username: payment.devedor_username,
        message: `@${username} confirmou seu pagamento de R$ ${payment.valor.toFixed(2).replace('.', ',')}! ✅`,
        type: 'payment_confirmed',
        ref_id: req.params.id,
        read: false,
        created_at: now
      });
    } else {
      await db.notifications.insert({
        _id: generateId(),
        to_username: payment.devedor_username,
        message: `@${username} contestou seu pagamento de R$ ${payment.valor.toFixed(2).replace('.', ',')}. Entre em contato!`,
        type: 'payment_rejected',
        ref_id: req.params.id,
        read: false,
        created_at: now
      });
    }

    res.json({ message: confirmed ? 'Pagamento confirmado!' : 'Pagamento contestado!' });
  } catch (error) {
    console.error('Confirm payment error:', error);
    res.status(500).json({ error: 'Erro ao confirmar pagamento.' });
  }
});

async function applyPaymentToExpenses(payment) {
  const { devedor_username, credor_username, valor, despesa_vinculada_id } = payment;

  if (despesa_vinculada_id) {
    await applyToExpense(despesa_vinculada_id, valor);
  } else {
    let restante = parseFloat(valor);
    const abertas = await db.expenses.find({
      devedor_username,
      credor_username,
      status: { $in: ['confirmed', 'partial'] }
    }).sort({ data_criacao: 1 });

    for (const expense of abertas) {
      if (restante <= 0) break;
      const pendente = expense.valor - expense.valor_pago;
      const aAbater = Math.min(restante, pendente);
      await applyToExpense(expense._id, aAbater);
      restante -= aAbater;
    }
  }
}

async function applyToExpense(expenseId, valor) {
  const expense = await db.expenses.findOne({ _id: expenseId });
  if (!expense) return;

  const novoValorPago = Math.min(expense.valor_pago + parseFloat(valor), expense.valor);
  const pago = novoValorPago >= expense.valor;
  const now = new Date().toISOString();

  await db.expenses.update(
    { _id: expenseId },
    { $set: { valor_pago: novoValorPago, status: pago ? 'paid' : 'partial', data_quitacao: pago ? now : null } }
  );
}

module.exports = router;