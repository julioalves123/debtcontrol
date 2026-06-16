// ===== CLIENTE DE API =====
const API_URL = '/api';

const Api = {
  getToken() {
    return localStorage.getItem('dc_token');
  },

  setToken(token) {
    localStorage.setItem('dc_token', token);
  },

  removeToken() {
    localStorage.removeItem('dc_token');
    localStorage.removeItem('dc_user');
  },

  getUser() {
    const u = localStorage.getItem('dc_user');
    return u ? JSON.parse(u) : null;
  },

  setUser(user) {
    localStorage.setItem('dc_user', JSON.stringify(user));
  },

  async request(method, endpoint, body = null) {
    const headers = { 'Content-Type': 'application/json' };
    const token = this.getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const config = { method, headers };
    if (body) config.body = JSON.stringify(body);

    const res = await fetch(`${API_URL}${endpoint}`, config);
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'Erro desconhecido');
    }

    return data;
  },

  get: (endpoint) => Api.request('GET', endpoint),
  post: (endpoint, body) => Api.request('POST', endpoint, body),
  patch: (endpoint, body) => Api.request('PATCH', endpoint, body),
  delete: (endpoint) => Api.request('DELETE', endpoint),

  // ===== AUTH =====
  auth: {
    async login(username, password) {
      const data = await Api.post('/auth/login', { username, password });
      Api.setToken(data.token);
      Api.setUser(data.user);
      return data;
    },
    async register(name, username, email, password) {
      return Api.post('/auth/register', { name, username, email, password });
    },
    async me() {
      return Api.get('/auth/me');
    },
    async findUser(username) {
      return Api.get(`/auth/find/${username}`);
    },
    async verifyPassword(password) {
      return Api.post('/auth/verify-password', { password });
    },
    logout() {
      Api.removeToken();
    }
  },

  // ===== DESPESAS =====
  despesas: {
    criar: (data) => Api.post('/despesas', data),
    listar: (params = {}) => {
      const query = new URLSearchParams(params).toString();
      return Api.get(`/despesas${query ? '?' + query : ''}`);
    },
    buscar: (id) => Api.get(`/despesas/${id}`),
    confirmar: (id, confirmed) => Api.patch(`/despesas/${id}/confirm`, { confirmed }),
    saldo: (partner) => Api.get(`/despesas/saldo/${partner}`),
    abertas: (credor) => Api.get(`/despesas/abertas/${credor}`),
    parceiros: () => Api.get('/despesas/info/partners'),
    resumo: () => Api.get('/despesas/info/summary'),
  },

  // ===== PAGAMENTOS =====
  pagamentos: {
    criar: (data) => Api.post('/pagamentos', data),
    listar: () => Api.get('/pagamentos'),
    confirmar: (id, confirmed) => Api.patch(`/pagamentos/${id}/confirm`, { confirmed }),
  },

  // ===== NOTIFICAÇÕES =====
  notifications: {
    listar: () => Api.get('/notifications'),
    unreadCount: () => Api.get('/notifications/unread-count'),
    marcarLida: (id) => Api.patch(`/notifications/${id}/read`),
    marcarTodasLidas: () => Api.patch('/notifications/read-all'),
  }
};