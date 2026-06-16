// ===== UTILITÁRIOS =====
function formatCurrency(value) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);
}

function formatDate(isoString) {
  if (!isoString) return '-';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  }).format(new Date(isoString));
}

function formatDateShort(isoString) {
  if (!isoString) return '-';
  const d = new Date(isoString);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Hoje';
  if (d.toDateString() === yesterday.toDateString()) return 'Ontem';
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }).format(d);
}

function togglePassword(inputId) {
  const input = document.getElementById(inputId);
  input.type = input.type === 'password' ? 'text' : 'password';
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  const icons = { success: 'fa-check-circle', error: 'fa-times-circle', warning: 'fa-exclamation-triangle', info: 'fa-info-circle' };
  toast.innerHTML = `<i class="fas ${icons[type] || 'fa-info-circle'}"></i> ${message}`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.3s';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

function setLoading(btnId, loading) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  btn.disabled = loading;
  btn.style.opacity = loading ? '0.7' : '1';
}

// ===== SCREENS =====
function showScreen(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(screenId).classList.add('active');
  if (screenId === 'screen-dashboard') renderDashboard();
  if (screenId === 'screen-notifications') loadNotifications();
}

function switchTab(tabId) {
  document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.getElementById(tabId).classList.add('active');
  const tabIndex = { 'tab-overview': 0, 'tab-expenses': 1, 'tab-payments': 2, 'tab-history': 3 };
  const tabs = document.querySelectorAll('.tab');
  if (tabs[tabIndex[tabId]]) tabs[tabIndex[tabId]].classList.add('active');
  renderDashboard();
}

// ===== MODAIS =====
function openModal(id) {
  document.getElementById(id).classList.add('active');
  document.body.style.overflow = 'hidden';
}

function closeModal(id) {
  document.getElementById(id).classList.remove('active');
  document.body.style.overflow = '';
}

document.querySelectorAll('.modal-overlay').forEach(overlay => {
  overlay.addEventListener('click', function (e) {
    if (e.target === this) {
      this.classList.remove('active');
      document.body.style.overflow = '';
    }
  });
});

// ===== AUTH HANDLERS =====
document.getElementById('form-login').addEventListener('submit', async function (e) {
  e.preventDefault();
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;

  try {
    setLoading('btn-login', true);
    const data = await Api.auth.login(username, password);
    updateNavUser(data.user);
    showScreen('screen-dashboard');
    showToast(`Bem-vindo, ${data.user.name}! 👋`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setLoading('btn-login', false);
  }
});

document.getElementById('form-register').addEventListener('submit', async function (e) {
  e.preventDefault();
  const name = document.getElementById('reg-name').value.trim();
  const username = document.getElementById('reg-username').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;
  const confirm = document.getElementById('reg-confirm').value;

  if (password !== confirm) { showToast('As senhas não coincidem!', 'error'); return; }

  try {
    setLoading('btn-register', true);
    await Api.auth.register(name, username, email, password);
    showToast('Conta criada! Faça login.', 'success');
    showScreen('screen-login');
    document.getElementById('form-register').reset();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setLoading('btn-register', false);
  }
});

function logout() {
  Api.auth.logout();
  showScreen('screen-login');
  showToast('Você saiu do sistema.', 'info');
}

function updateNavUser(user) {
  document.getElementById('nav-username').textContent = '@' + user.username;
  document.getElementById('nav-avatar').textContent = user.avatar;
}

// ===== DASHBOARD =====
let currentExpenseId = null;
let currentPaymentId = null;

async function renderDashboard() {
  if (!Api.getToken()) return;
  await Promise.all([
    updateSummaryCards(),
    renderRelations(),
    renderExpenses(),
    renderPayments(),
    renderHistory(),
    updateNotifBadge()
  ]);
}

async function updateSummaryCards() {
  try {
    const { teDevem, voceDeve, saldo } = await Api.despesas.resumo();
    document.getElementById('total-credit').textContent = formatCurrency(teDevem);
    document.getElementById('total-debit').textContent = formatCurrency(voceDeve);
    const balEl = document.getElementById('total-balance');
    balEl.textContent = formatCurrency(Math.abs(saldo));
    balEl.style.color = saldo >= 0 ? 'var(--success)' : 'var(--danger)';
  } catch (err) { console.error(err); }
}

async function renderRelations() {
  const container = document.getElementById('relations-list');
  container.innerHTML = '<div class="empty-state"><i class="fas fa-spinner fa-spin"></i><p>Carregando...</p></div>';

  try {
    const { partners } = await Api.despesas.parceiros();
    if (!partners.length) {
      container.innerHTML = `
        <div class="empty-state">
          <i class="fas fa-users"></i>
          <p>Nenhuma relação financeira ainda</p>
          <small>Lance uma despesa para começar</small>
        </div>`;
      return;
    }

    const user = Api.getUser();
    container.innerHTML = '';

    for (const partner of partners) {
      try {
        const { saldo, userDevePartner, partnerDeveUser } = await Api.despesas.saldo(partner.username);
        const card = document.createElement('div');
        card.className = 'relation-card';
        card.innerHTML = `
          <div class="relation-header">
            <div class="relation-user">
              <div class="user-avatar">${partner.avatar || partner.username.charAt(0).toUpperCase()}</div>
              <div class="relation-user-info">
                <h4>${partner.name || partner.username}</h4>
                <p>@${partner.username}</p>
              </div>
            </div>
            <div class="relation-balance">
              <div class="amount ${saldo >= 0 ? 'positive' : 'negative'}">
                ${formatCurrency(Math.abs(saldo))}
              </div>
              <div class="label">
                ${saldo > 0 ? '✅ Te deve' : saldo < 0 ? '❌ Você deve' : '✅ Quitado'}
              </div>
            </div>
          </div>
          <div class="relation-actions">
            <button class="btn btn-primary btn-sm" onclick="openModalDespesaFor('${partner.username}')">
              <i class="fas fa-plus"></i> Nova Despesa
            </button>
            ${saldo < 0 ? `
              <button class="btn btn-success btn-sm" onclick="openModalPagamentoFor('${partner.username}')">
                <i class="fas fa-money-bill-wave"></i> Pagar
              </button>` : ''}
          </div>
        `;
        container.appendChild(card);
      } catch (e) { /* continua */ }
    }
  } catch (err) {
    container.innerHTML = '<div class="empty-state"><p>Erro ao carregar</p></div>';
  }
}

async function renderExpenses() {
  const container = document.getElementById('expenses-list');
  container.innerHTML = '<div class="empty-state"><i class="fas fa-spinner fa-spin"></i></div>';

  try {
    const status = document.getElementById('filter-expense-status')?.value || 'all';
    const type = document.getElementById('filter-expense-type')?.value || 'all';
    const params = {};
    if (status !== 'all') params.status = status;
    if (type !== 'all') params.type = type;

    const { expenses } = await Api.despesas.listar(params);
    const user = Api.getUser();

    if (!expenses.length) {
      container.innerHTML = '<div class="empty-state"><i class="fas fa-receipt"></i><p>Nenhuma despesa encontrada</p></div>';
      return;
    }

    container.innerHTML = expenses.map(e => buildExpenseCard(e, user.username)).join('');
  } catch (err) {
    container.innerHTML = '<div class="empty-state"><p>Erro ao carregar despesas</p></div>';
  }
}

function buildExpenseCard(e, username) {
  const iAmCredor = e.credor_username === username;
  const other = iAmCredor ? e.devedor_username : e.credor_username;
  const otherName = iAmCredor ? e.devedor_name : e.credor_name;
  const pct = e.valor > 0 ? (e.valor_pago / e.valor) * 100 : 0;
  const restante = e.valor - e.valor_pago;

  const statusLabels = {
    pending: '⏳ Aguard. Confirmação',
    confirmed: '✅ Confirmada',
    partial: '🔄 Parcial',
    paid: '✅ Quitada',
    rejected: '❌ Rejeitada'
  };

  const catEmojis = {
    'Alimentação': '🍔', 'Transporte': '🚗', 'Lazer': '🎮',
    'Saúde': '💊', 'Compras': '🛍️', 'Moradia': '🏠', 'Viagem': '✈️', 'Outro': '📦'
  };

  let actions = '';
  if (e.status === 'pending' && e.devedor_username === username) {
    actions += `<button class="btn btn-success btn-sm" onclick="openConfirmExpense('${e.id}')">
      <i class="fas fa-check"></i> Confirmar</button>`;
  }
  if (['confirmed', 'partial'].includes(e.status) && e.devedor_username === username) {
    actions += `<button class="btn btn-primary btn-sm" onclick="openModalPagamentoFor('${e.credor_username}', false, '${e.id}')">
      <i class="fas fa-money-bill-wave"></i> Pagar</button>`;
  }

  return `
    <div class="list-item status-${e.status}">
      <div class="list-item-header">
        <div>
          <div class="list-item-title">
            ${catEmojis[e.categoria] || '📦'} ${e.descricao}
            <span class="status-badge ${e.status}">${statusLabels[e.status]}</span>
          </div>
          <div class="list-item-meta">
            <span><i class="fas fa-user"></i> ${iAmCredor ? `Para: ${otherName} (@${other})` : `De: ${e.credor_name} (@${e.credor_username})`}</span>
            <span><i class="fas fa-calendar"></i> ${formatDate(e.data_criacao)}</span>
            <span><i class="fas fa-tag"></i> ${e.categoria}</span>
          </div>
        </div>
        <div class="list-item-amount">
          <div class="value ${iAmCredor ? 'credit' : 'debit'}">${formatCurrency(e.valor)}</div>
          ${e.status === 'partial' ? `<div class="remaining">Restante: ${formatCurrency(restante)}</div>` : ''}
        </div>
      </div>
      ${['partial', 'paid'].includes(e.status) ? `
        <div class="progress-bar">
          <div class="progress-fill" style="width: ${pct}%"></div>
        </div>
        <small style="color: var(--gray-400); font-size: 11px;">${pct.toFixed(0)}% pago</small>` : ''}
      <div class="list-item-footer">
        <div class="list-item-actions">${actions}</div>
        <button class="btn btn-secondary btn-sm" onclick="showExpenseDetails('${e.id}')">
          <i class="fas fa-eye"></i> Detalhes
        </button>
      </div>
    </div>`;
}

async function renderPayments() {
  const container = document.getElementById('payments-list');
  container.innerHTML = '<div class="empty-state"><i class="fas fa-spinner fa-spin"></i></div>';
  try {
    const { payments } = await Api.pagamentos.listar();
    const user = Api.getUser();

    if (!payments.length) {
      container.innerHTML = '<div class="empty-state"><i class="fas fa-money-bill-wave"></i><p>Nenhum pagamento registrado</p></div>';
      return;
    }

    const statusLabels = {
      pending_confirmation: '⏳ Aguard. Confirmação',
      confirmed: '✅ Confirmado',
      rejected: '❌ Contestado'
    };

    container.innerHTML = payments.map(p => {
      const iAmDevedor = p.devedor_username === user.username;
      const other = iAmDevedor ? p.credor_username : p.devedor_username;
      const otherName = iAmDevedor ? p.credor_name : p.devedor_name;
      const canConfirm = p.status === 'pending_confirmation' && p.credor_username === user.username;

      return `
        <div class="list-item status-${p.status === 'confirmed' ? 'paid' : p.status === 'pending_confirmation' ? 'pending' : 'rejected'}">
          <div class="list-item-header">
            <div>
              <div class="list-item-title">
                💸 Pagamento ${iAmDevedor ? 'enviado' : 'recebido'}
                <span class="status-badge ${p.status === 'confirmed' ? 'paid' : p.status === 'pending_confirmation' ? 'pending' : 'rejected'}">
                  ${statusLabels[p.status]}
                </span>
              </div>
              <div class="list-item-meta">
                <span><i class="fas fa-user"></i> ${iAmDevedor ? `Para: ${otherName}` : `De: ${otherName}`} (@${other})</span>
                <span><i class="fas fa-calendar"></i> ${formatDate(p.data_criacao)}</span>
                <span><i class="fas fa-credit-card"></i> ${p.forma}</span>
              </div>
            </div>
            <div class="list-item-amount">
              <div class="value ${iAmDevedor ? 'debit' : 'credit'}">${formatCurrency(p.valor)}</div>
            </div>
          </div>
          ${canConfirm ? `
            <div class="list-item-footer">
              <button class="btn btn-success btn-sm" onclick="openConfirmPayment('${p.id}')">
                <i class="fas fa-check"></i> Confirmar Recebimento
              </button>
              <div></div>
            </div>` : ''}
        </div>`;
    }).join('');
  } catch (err) {
    container.innerHTML = '<div class="empty-state"><p>Erro ao carregar pagamentos</p></div>';
  }
}

async function renderHistory() {
  const container = document.getElementById('history-list');
  container.innerHTML = '<div class="empty-state"><i class="fas fa-spinner fa-spin"></i></div>';
  try {
    const search = document.getElementById('history-search')?.value.toLowerCase() || '';
    const month = document.getElementById('history-month')?.value || '';
    const user = Api.getUser();

    const [{ expenses }, { payments }] = await Promise.all([
      Api.despesas.listar(),
      Api.pagamentos.listar()
    ]);

    let all = [
      ...expenses.map(e => ({ ...e, _type: 'expense', _date: e.data_criacao })),
      ...payments.map(p => ({ ...p, _type: 'payment', _date: p.data_criacao }))
    ].sort((a, b) => new Date(b._date) - new Date(a._date));

    if (search) {
      all = all.filter(item => {
        const text = item._type === 'expense'
          ? `${item.descricao} ${item.credor_username} ${item.devedor_username}`.toLowerCase()
          : `${item.credor_username} ${item.devedor_username} ${item.forma}`.toLowerCase();
        return text.includes(search);
      });
    }

    if (month) all = all.filter(item => item._date?.startsWith(month));

    if (!all.length) {
      container.innerHTML = '<div class="empty-state"><i class="fas fa-history"></i><p>Nenhum registro encontrado</p></div>';
      return;
    }

    const groups = {};
    all.forEach(item => {
      const key = formatDateShort(item._date);
      if (!groups[key]) groups[key] = [];
      groups[key].push(item);
    });

    container.innerHTML = Object.entries(groups).map(([date, items]) => `
      <div class="history-date-group">
        <div class="history-date-label">${date}</div>
        ${items.map(item => {
          if (item._type === 'expense') {
            const iAmCredor = item.credor_username === user.username;
            return `
              <div class="list-item status-${item.status}" style="margin-bottom:8px">
                <div class="list-item-header">
                  <div>
                    <div class="list-item-title">🧾 ${item.descricao}
                      <span class="status-badge ${item.status}">${item.status}</span>
                    </div>
                    <div class="list-item-meta">
                      <span>@${iAmCredor ? item.devedor_username : item.credor_username}</span>
                      <span>${item.categoria}</span>
                    </div>
                  </div>
                  <div class="value ${iAmCredor ? 'credit' : 'debit'}" style="font-weight:700">
                    ${iAmCredor ? '+' : '-'}${formatCurrency(item.valor)}
                  </div>
                </div>
              </div>`;
          } else {
            const iAmDevedor = item.devedor_username === user.username;
            return `
              <div class="list-item status-${item.status === 'confirmed' ? 'paid' : 'pending'}" style="margin-bottom:8px">
                <div class="list-item-header">
                  <div>
                    <div class="list-item-title">💸 Pagamento ${iAmDevedor ? 'enviado' : 'recebido'}</div>
                    <div class="list-item-meta">
                      <span>@${iAmDevedor ? item.credor_username : item.devedor_username}</span>
                      <span>${item.forma}</span>
                    </div>
                  </div>
                  <div class="value ${iAmDevedor ? 'debit' : 'credit'}" style="font-weight:700">
                    ${iAmDevedor ? '-' : '+'}${formatCurrency(item.valor)}
                  </div>
                </div>
              </div>`;
          }
        }).join('')}
      </div>
    `).join('');
  } catch (err) {
    container.innerHTML = '<div class="empty-state"><p>Erro ao carregar histórico</p></div>';
  }
}

// ===== NOTIFICAÇÕES =====
async function loadNotifications() {
  const container = document.getElementById('notifications-list');
  try {
    const { notifications } = await Api.notifications.listar();
    await Api.notifications.marcarTodasLidas();
    updateNotifBadge();

    if (!notifications.length) {
      container.innerHTML = '<div class="empty-state"><i class="fas fa-bell-slash"></i><p>Nenhuma notificação</p></div>';
      return;
    }

    const icons = {
      expense_pending: 'fa-receipt', expense_confirmed: 'fa-check-circle',
      expense_rejected: 'fa-times-circle', payment_pending: 'fa-money-bill-wave',
      payment_confirmed: 'fa-check-circle', payment_rejected: 'fa-exclamation-triangle'
    };

    container.innerHTML = notifications.map(n => `
      <div class="notification-item ${n.read ? '' : 'unread'}" 
           onclick="handleNotifClick('${n.id}', '${n.type}', '${n.ref_id}')">
        <div class="notification-icon">
          <i class="fas ${icons[n.type] || 'fa-bell'}"></i>
        </div>
        <div class="notification-content">
          <p>${n.message}</p>
          <small><i class="fas fa-clock"></i> ${formatDate(n.created_at)}</small>
        </div>
      </div>`).join('');
  } catch (err) {
    container.innerHTML = '<div class="empty-state"><p>Erro ao carregar notificações</p></div>';
  }
}

async function updateNotifBadge() {
  try {
    const { count } = await Api.notifications.unreadCount();
    const badge = document.getElementById('notif-badge');
    if (!badge) return;
    if (count > 0) {
      badge.textContent = count > 9 ? '9+' : count;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  } catch (e) { /* silencioso */ }
}

function handleNotifClick(id, type, refId) {
  Api.notifications.marcarLida(id);
  if (type === 'expense_pending') openConfirmExpense(refId);
  else if (type === 'payment_pending') openConfirmPayment(refId);
  else { showScreen('screen-dashboard'); switchTab('tab-expenses'); }
}

// ===== MODAL DESPESA =====
function openModalDespesa() {
  document.getElementById('form-despesa').reset();
  document.getElementById('user-check-msg').textContent = '';
  openModal('modal-despesa');
}

function openModalDespesaFor(username) {
  openModalDespesa();
  setTimeout(() => { document.getElementById('despesa-user').value = username; }, 100);
}

let userCheckTimeout;
document.getElementById('despesa-user')?.addEventListener('input', function () {
  clearTimeout(userCheckTimeout);
  const username = this.value.trim();
  const msg = document.getElementById('user-check-msg');
  if (!username) { msg.textContent = ''; return; }

  userCheckTimeout = setTimeout(async () => {
    const currentUser = Api.getUser();
    if (username === currentUser?.username) {
      msg.textContent = '❌ Você não pode lançar despesa para si mesmo.';
      msg.style.color = 'var(--danger)';
      return;
    }
    try {
      const { user } = await Api.auth.findUser(username);
      msg.textContent = `✅ ${user.name} encontrado!`;
      msg.style.color = 'var(--success)';
    } catch {
      msg.textContent = '❌ Usuário não encontrado.';
      msg.style.color = 'var(--danger)';
    }
  }, 500);
});

document.getElementById('form-despesa').addEventListener('submit', async function (e) {
  e.preventDefault();
  const devedorUsername = document.getElementById('despesa-user').value.trim();
  const descricao = document.getElementById('despesa-desc').value.trim();
  const valor = parseFloat(document.getElementById('despesa-valor').value);
  const categoria = document.getElementById('despesa-categoria').value;
  const observacao = document.getElementById('despesa-obs').value.trim();

  try {
    await Api.despesas.criar({ devedorUsername, descricao, valor, categoria, observacao });
    closeModal('modal-despesa');
    renderDashboard();
    showToast(`Despesa lançada! Aguardando confirmação de @${devedorUsername}.`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
});

// ===== CONFIRMAR DESPESA =====
async function openConfirmExpense(expenseId) {
  try {
    const { expense } = await Api.despesas.buscar(expenseId);
    currentExpenseId = expenseId;

    document.getElementById('confirm-expense-details').innerHTML = `
      <table>
        <tr><td>Lançado por</td><td>@${expense.credor_username} (${expense.credor_name})</td></tr>
        <tr><td>Descrição</td><td>${expense.descricao}</td></tr>
        <tr><td>Categoria</td><td>${expense.categoria}</td></tr>
        <tr><td>Valor</td><td style="color:var(--danger);font-size:16px;font-weight:700">${formatCurrency(expense.valor)}</td></tr>
        <tr><td>Data</td><td>${formatDate(expense.data_criacao)}</td></tr>
        ${expense.observacao ? `<tr><td>Obs.</td><td>${expense.observacao}</td></tr>` : ''}
      </table>`;
    document.getElementById('confirm-expense-password').value = '';
    openModal('modal-confirmar-despesa');
  } catch (err) {
    showToast('Despesa não encontrada.', 'error');
  }
}

async function confirmExpense() {
  const password = document.getElementById('confirm-expense-password').value;
  if (!password) { showToast('Digite sua senha!', 'warning'); return; }

  try {
    const { valid } = await Api.auth.verifyPassword(password);
    if (!valid) { showToast('Senha incorreta!', 'error'); return; }

    await Api.despesas.confirmar(currentExpenseId, true);
    closeModal('modal-confirmar-despesa');
    renderDashboard();
    showToast('Despesa confirmada! ✅', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function rejectExpense() {
  const password = document.getElementById('confirm-expense-password').value;
  if (!password) { showToast('Digite sua senha!', 'warning'); return; }
  if (!confirm('Tem certeza que deseja REJEITAR esta despesa?')) return;

  try {
    const { valid } = await Api.auth.verifyPassword(password);
    if (!valid) { showToast('Senha incorreta!', 'error'); return; }

    await Api.despesas.confirmar(currentExpenseId, false);
    closeModal('modal-confirmar-despesa');
    renderDashboard();
    showToast('Despesa rejeitada!', 'warning');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ===== MODAL PAGAMENTO =====
function openModalPagamento() {
  document.getElementById('form-pagamento').reset();
  document.getElementById('pag-valor-info').textContent = '';
  document.getElementById('pag-despesa-vinculada').innerHTML =
    '<option value="">Pagamento geral / múltiplas despesas</option>';
  openModal('modal-pagamento');
}

function openModalPagamentoFor(credorUsername, isCobranca = false, expenseId = null) {
  openModalPagamento();
  setTimeout(async () => {
    document.getElementById('pag-credor').value = credorUsername;
    await loadDespesasVinculadas(credorUsername, expenseId);
    if (isCobranca) showToast('Compartilhe suas informações de pagamento!', 'warning');
  }, 100);
}

async function loadDespesasVinculadas(credorUsername, preselectId = null) {
  const select = document.getElementById('pag-despesa-vinculada');
  select.innerHTML = '<option value="">Pagamento geral / múltiplas despesas</option>';
  const info = document.getElementById('pag-valor-info');

  if (!credorUsername) return;

  try {
    const { expenses } = await Api.despesas.abertas(credorUsername);
    expenses.forEach(e => {
      const opt = document.createElement('option');
      opt.value = e.id;
      opt.textContent = `${e.descricao} - ${formatCurrency(e.valor - e.valor_pago)} restante`;
      if (preselectId && e.id === preselectId) {
        opt.selected = true;
        document.getElementById('pag-valor').value = (e.valor - e.valor_pago).toFixed(2);
      }
      select.appendChild(opt);
    });

    const { userDevePartner } = await Api.despesas.saldo(credorUsername);
    if (userDevePartner > 0) {
      info.textContent = `Total que você deve para @${credorUsername}: ${formatCurrency(userDevePartner)}`;
      info.style.color = 'var(--danger)';
    } else {
      info.textContent = `Você não tem dívidas com @${credorUsername}`;
      info.style.color = 'var(--success)';
    }
  } catch (e) { /* silencioso */ }
}

document.getElementById('pag-credor')?.addEventListener('blur', function () {
  loadDespesasVinculadas(this.value.trim());
});

document.getElementById('pag-despesa-vinculada')?.addEventListener('change', async function () {
  if (this.value) {
    try {
      const { expense } = await Api.despesas.buscar(this.value);
      document.getElementById('pag-valor').value = (expense.valor - expense.valor_pago).toFixed(2);
    } catch (e) { /* silencioso */ }
  }
});

document.getElementById('form-pagamento').addEventListener('submit', async function (e) {
  e.preventDefault();
  const credorUsername = document.getElementById('pag-credor').value.trim();
  const valor = parseFloat(document.getElementById('pag-valor').value);
  const forma = document.getElementById('pag-forma').value;
  const observacao = document.getElementById('pag-obs').value.trim();
  const despesaVinculadaId = document.getElementById('pag-despesa-vinculada').value || null;

  try {
    await Api.pagamentos.criar({ credorUsername, valor, forma, observacao, despesaVinculadaId });
    closeModal('modal-pagamento');
    renderDashboard();
    showToast(`Pagamento registrado! Aguardando confirmação de @${credorUsername}.`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
});

// ===== CONFIRMAR PAGAMENTO =====
async function openConfirmPayment(paymentId) {
  try {
    const { payments } = await Api.pagamentos.listar();
    const payment = payments.find(p => p.id === paymentId);
    if (!payment) { showToast('Pagamento não encontrado.', 'error'); return; }

    currentPaymentId = paymentId;
    document.getElementById('confirm-payment-details').innerHTML = `
      <table>
        <tr><td>Pagador</td><td>@${payment.devedor_username} (${payment.devedor_name})</td></tr>
        <tr><td>Valor</td><td style="color:var(--success);font-size:16px;font-weight:700">${formatCurrency(payment.valor)}</td></tr>
        <tr><td>Forma</td><td>${payment.forma}</td></tr>
        <tr><td>Data</td><td>${formatDate(payment.data_criacao)}</td></tr>
        ${payment.observacao ? `<tr><td>Obs.</td><td>${payment.observacao}</td></tr>` : ''}
      </table>`;
    document.getElementById('confirm-payment-password').value = '';
    openModal('modal-confirmar-pagamento');
  } catch (err) {
    showToast('Erro ao carregar pagamento.', 'error');
  }
}

async function confirmPayment() {
  const password = document.getElementById('confirm-payment-password').value;
  if (!password) { showToast('Digite sua senha!', 'warning'); return; }

  try {
    const { valid } = await Api.auth.verifyPassword(password);
    if (!valid) { showToast('Senha incorreta!', 'error'); return; }

    await Api.pagamentos.confirmar(currentPaymentId, true);
    closeModal('modal-confirmar-pagamento');
    renderDashboard();
    showToast('Pagamento confirmado! ✅', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function rejectPayment() {
  const password = document.getElementById('confirm-payment-password').value;
  if (!password) { showToast('Digite sua senha!', 'warning'); return; }
  if (!confirm('Tem certeza que deseja CONTESTAR este pagamento?')) return;

  try {
    const { valid } = await Api.auth.verifyPassword(password);
    if (!valid) { showToast('Senha incorreta!', 'error'); return; }

    await Api.pagamentos.confirmar(currentPaymentId, false);
    closeModal('modal-confirmar-pagamento');
    renderDashboard();
    showToast('Pagamento contestado!', 'warning');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function showExpenseDetails(id) {
  try {
    const { expense } = await Api.despesas.buscar(id);
    const restante = expense.valor - expense.valor_pago;
    const pct = expense.valor > 0 ? (expense.valor_pago / expense.valor * 100).toFixed(0) : 0;

    document.getElementById('modal-detalhes-body').innerHTML = `
      <div class="detail-section">
        <h4>Informações da Despesa</h4>
        <div class="detail-row"><span>Descrição</span><span>${expense.descricao}</span></div>
        <div class="detail-row"><span>Categoria</span><span>${expense.categoria}</span></div>
        <div class="detail-row"><span>Credor</span><span>${expense.credor_name} (@${expense.credor_username})</span></div>
        <div class="detail-row"><span>Devedor</span><span>${expense.devedor_name} (@${expense.devedor_username})</span></div>
        <div class="detail-row"><span>Valor Total</span><span style="color:var(--primary);font-size:16px">${formatCurrency(expense.valor)}</span></div>
        <div class="detail-row"><span>Valor Pago</span><span style="color:var(--success)">${formatCurrency(expense.valor_pago)}</span></div>
        <div class="detail-row"><span>Restante</span><span style="color:var(--danger)">${formatCurrency(restante)}</span></div>
        <div class="detail-row"><span>Status</span><span><span class="status-badge ${expense.status}">${expense.status}</span></span></div>
        <div class="detail-row"><span>Lançado em</span><span>${formatDate(expense.data_criacao)}</span></div>
        ${expense.data_confirmacao ? `<div class="detail-row"><span>Confirmado em</span><span>${formatDate(expense.data_confirmacao)}</span></div>` : ''}
        ${expense.data_quitacao ? `<div class="detail-row"><span>Quitado em</span><span>${formatDate(expense.data_quitacao)}</span></div>` : ''}
        ${expense.observacao ? `<div class="detail-row"><span>Observação</span><span>${expense.observacao}</span></div>` : ''}
      </div>
      ${['partial', 'paid'].includes(expense.status) ? `
        <div class="progress-bar" style="height:10px;margin-bottom:8px">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>
        <small style="color:var(--gray-400)">${pct}% pago</small>` : ''}
    `;
    openModal('modal-detalhes');
  } catch (err) {
    showToast('Erro ao carregar detalhes.', 'error');
  }
}

document.getElementById('filter-expense-status')?.addEventListener('change', renderExpenses);
document.getElementById('filter-expense-type')?.addEventListener('change', renderExpenses);

// ===== INICIALIZAÇÃO =====
(async function init() {
  const token = Api.getToken();
  if (token) {
    try {
      const { user } = await Api.auth.me();
      Api.setUser(user);
      updateNavUser(user);
      showScreen('screen-dashboard');
    } catch {
      Api.removeToken();
      showScreen('screen-login');
    }
  } else {
    showScreen('screen-login');
  }
})();