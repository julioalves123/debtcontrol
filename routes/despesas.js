const express = require('express');
const router = express.Router();
const db = require('../database');
const { generateId, authMiddleware } = require('./middleware');

router.use(authMiddleware);

// CRIAR DESPESA
router.post('/', async (req, res) => {
  try {
    const { devedorUsername, descricao, valor, categoria, observacao } = req.body;
    const credorUsername = req.username;

    if (!devedorUsername || !descricao || !valor || !categoria)
      return res.status(400).json({ error: 'Campos obrigatórios faltando.' });

    if (devedorUsername === credorUsername)
      return res.status(400).json({ error: 'Você não pode lançar despesa para si mesmo.' });

    if (parseFloat(valor) <= 0)
      return res.status(400).json({ error: 'O valor deve ser maior que zero.' });

    const devedor = await db.users.findOne({ username: devedorUsername.toLowerCase() });
    if (!devedor) return res.status(404).json({ error: 'Usuário devedor não encontrado.' });

    const expense = {
      _id: generateId(),
      credor_username: credorUsername,
      devedor_username: devedorUsername.toLowerCase(),
      descricao: descricao.trim(),
      valor: parseFloat(valor),
      valor_pago: 0,
      categoria,
      observacao: observacao?.trim() || null,
      status: 'pending',
      data_criacao: new Date().toISOString(),
      data_confirmacao: null,
      data_quitacao: null
    };

    await db.expenses.insert(expense);

    // Buscar nomes para enriquecer a resposta
    const credor = await db.users.findOne({ username: credorUsername });

    // Notificação
    await db.notifications.insert({
      _id: generateId(),
      to_username: devedorUsername.toLowerCase(),
      message: `@${credorUsername} lançou uma despesa de R$ ${parseFloat(valor).toFixed(2).replace('.', ',')} para você: "${descricao}"`,
      type: 'expense_pending',
      ref_id: expense._id,
      read: false,
      created_at: new Date().toISOString()
    });

    res.status(201).json({ expense });
  } catch (error) {
    console.error('Create expense error:', error);
    res.status(500).json({ error: 'Erro ao criar despesa.' });
  }
});

// LISTAR DESPESAS
router.get('/', async (req, res) => {
  try {
    const { status, type } = req.query;
    const username = req.username;

    let query = { $or: [{ credor_username: username }, { devedor_username: username }] };

    if (status && status !== 'all') query.status = status;
    if (type === 'sent') query = { credor_username: username, ...(status && status !== 'all' ? { status } : {}) };
    if (type === 'received') query = { devedor_username: username, ...(status && status !== 'all' ? { status } : {}) };

    let expenses = await db.expenses.find(query).sort({ data_criacao: -1 });

    // Enriquecer com nomes
    expenses = await Promise.all(expenses.map(async e => {
      const credor = await db.users.findOne({ username: e.credor_username });
      const devedor = await db.users.findOne({ username: e.devedor_username });
      return {
        ...e,
        id: e._id,
        credor_name: credor?.name || e.credor_username,
        credor_avatar: credor?.avatar || '?',
        devedor_name: devedor?.name || e.devedor_username,
        devedor_avatar: devedor?.avatar || '?'
      };
    }));

    res.json({ expenses });
  } catch (error) {
    console.error('List expenses error:', error);
    res.status(500).json({ error: 'Erro ao buscar despesas.' });
  }
});

// BUSCAR POR ID
router.get('/info/summary', async (req, res) => {
  try {
    const username = req.username;

    const creditExpenses = await db.expenses.find({
      credor_username: username,
      status: { $in: ['confirmed', 'partial'] }
    });

    const debitExpenses = await db.expenses.find({
      devedor_username: username,
      status: { $in: ['confirmed', 'partial'] }
    });

    const teDevem = creditExpenses.reduce((sum, e) => sum + (e.valor - e.valor_pago), 0);
    const voceDeve = debitExpenses.reduce((sum, e) => sum + (e.valor - e.valor_pago), 0);

    res.json({ teDevem, voceDeve, saldo: teDevem - voceDeve });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao calcular resumo.' });
  }
});

router.get('/info/partners', async (req, res) => {
  try {
    const username = req.username;
    const allExpenses = await db.expenses.find({
      $or: [{ credor_username: username }, { devedor_username: username }]
    });

    const partnerSet = new Set();
    allExpenses.forEach(e => {
      if (e.credor_username === username) partnerSet.add(e.devedor_username);
      else partnerSet.add(e.credor_username);
    });

    const partners = await Promise.all([...partnerSet].map(async p => {
      const user = await db.users.findOne({ username: p });
      return { username: p, name: user?.name || p, avatar: user?.avatar || p.charAt(0).toUpperCase() };
    }));

    res.json({ partners });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar parceiros.' });
  }
});

router.get('/saldo/:partnerUsername', async (req, res) => {
  try {
    const username = req.username;
    const partner = req.params.partnerUsername;

    const userDevePartnerExp = await db.expenses.find({
      devedor_username: username,
      credor_username: partner,
      status: { $in: ['confirmed', 'partial'] }
    });

    const partnerDeveUserExp = await db.expenses.find({
      devedor_username: partner,
      credor_username: username,
      status: { $in: ['confirmed', 'partial'] }
    });

    const userDevePartner = userDevePartnerExp.reduce((sum, e) => sum + (e.valor - e.valor_pago), 0);
    const partnerDeveUser = partnerDeveUserExp.reduce((sum, e) => sum + (e.valor - e.valor_pago), 0);

    res.json({ userDevePartner, partnerDeveUser, saldo: partnerDeveUser - userDevePartner });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao calcular saldo.' });
  }
});

router.get('/abertas/:credorUsername', async (req, res) => {
  try {
    const expenses = await db.expenses.find({
      devedor_username: req.username,
      credor_username: req.params.credorUsername,
      status: { $in: ['confirmed', 'partial'] }
    }).sort({ data_criacao: 1 });

    res.json({ expenses: expenses.map(e => ({ ...e, id: e._id })) });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar despesas abertas.' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const username = req.username;
    const expense = await db.expenses.findOne({
      _id: req.params.id,
      $or: [{ credor_username: username }, { devedor_username: username }]
    });

    if (!expense) return res.status(404).json({ error: 'Despesa não encontrada.' });

    const credor = await db.users.findOne({ username: expense.credor_username });
    const devedor = await db.users.findOne({ username: expense.devedor_username });

    res.json({
      expense: {
        ...expense,
        id: expense._id,
        credor_name: credor?.name || expense.credor_username,
        devedor_name: devedor?.name || expense.devedor_username
      }
    });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar despesa.' });
  }
});

// CONFIRMAR/REJEITAR
router.patch('/:id/confirm', async (req, res) => {
  try {
    const { confirmed } = req.body;
    const username = req.username;

    const expense = await db.expenses.findOne({ _id: req.params.id });
    if (!expense) return res.status(404).json({ error: 'Despesa não encontrada.' });
    if (expense.devedor_username !== username)
      return res.status(403).json({ error: 'Apenas o devedor pode confirmar.' });
    if (expense.status !== 'pending')
      return res.status(400).json({ error: 'Despesa não está pendente.' });

    const now = new Date().toISOString();
    await db.expenses.update(
      { _id: req.params.id },
      { $set: { status: confirmed ? 'confirmed' : 'rejected', data_confirmacao: now } }
    );

    const msg = confirmed
      ? `@${username} confirmou a despesa "${expense.descricao}" de R$ ${expense.valor.toFixed(2).replace('.', ',')}`
      : `@${username} rejeitou a despesa "${expense.descricao}" de R$ ${expense.valor.toFixed(2).replace('.', ',')}`;

    await db.notifications.insert({
      _id: generateId(),
      to_username: expense.credor_username,
      message: msg,
      type: confirmed ? 'expense_confirmed' : 'expense_rejected',
      ref_id: req.params.id,
      read: false,
      created_at: now
    });

    res.json({ message: confirmed ? 'Despesa confirmada!' : 'Despesa rejeitada!' });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao confirmar despesa.' });
  }
});

module.exports = router;