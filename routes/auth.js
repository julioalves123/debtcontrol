const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../database');
const { generateId, authMiddleware } = require('./middleware');

// REGISTRO
router.post('/register', async (req, res) => {
  try {
    const { name, username, email, password } = req.body;

    if (!name || !username || !email || !password)
      return res.status(400).json({ error: 'Todos os campos são obrigatórios.' });

    if (!/^[a-zA-Z0-9.]+$/.test(username))
      return res.status(400).json({ error: 'Usuário deve conter apenas letras, números e ponto.' });

    if (username.length < 3)
      return res.status(400).json({ error: 'Usuário deve ter no mínimo 3 caracteres.' });

    if (password.length < 6)
      return res.status(400).json({ error: 'Senha deve ter no mínimo 6 caracteres.' });

    // Verificar se já existe
    const existingUsername = await db.users.findOne({ username: username.toLowerCase() });
    if (existingUsername)
      return res.status(400).json({ error: 'Nome de usuário já está em uso.' });

    const existingEmail = await db.users.findOne({ email: email.toLowerCase() });
    if (existingEmail)
      return res.status(400).json({ error: 'E-mail já cadastrado.' });

    const hashedPassword = await bcrypt.hash(password, 12);

    const newUser = {
      _id: generateId(),
      name: name.trim(),
      username: username.toLowerCase(),
      email: email.toLowerCase(),
      password: hashedPassword,
      avatar: name.trim().charAt(0).toUpperCase(),
      created_at: new Date().toISOString()
    };

    await db.users.insert(newUser);
    res.status(201).json({ message: 'Conta criada com sucesso!' });

  } catch (error) {
    console.error('Register error:', error);
    if (error.errorType === 'uniqueViolated')
      return res.status(400).json({ error: 'Usuário ou e-mail já cadastrado.' });
    res.status(500).json({ error: 'Erro ao criar conta.' });
  }
});

// LOGIN
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password)
      return res.status(400).json({ error: 'Usuário e senha são obrigatórios.' });

    const user = await db.users.findOne({ username: username.toLowerCase() });
    if (!user)
      return res.status(401).json({ error: 'Usuário ou senha incorretos.' });

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword)
      return res.status(401).json({ error: 'Usuário ou senha incorretos.' });

    const token = jwt.sign(
      { id: user._id, username: user.username },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      token,
      user: {
        id: user._id,
        name: user.name,
        username: user.username,
        email: user.email,
        avatar: user.avatar
      }
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Erro ao fazer login.' });
  }
});

// VERIFICAR TOKEN
router.get('/me', authMiddleware, async (req, res) => {
  try {
    const user = await db.users.findOne({ _id: req.userId });
    if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });
    res.json({ user: { id: user._id, name: user.name, username: user.username, email: user.email, avatar: user.avatar } });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar usuário.' });
  }
});

// BUSCAR USUÁRIO
router.get('/find/:username', authMiddleware, async (req, res) => {
  try {
    const user = await db.users.findOne({ username: req.params.username.toLowerCase() });
    if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });
    res.json({ user: { id: user._id, name: user.name, username: user.username, avatar: user.avatar } });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar usuário.' });
  }
});

// VERIFICAR SENHA
router.post('/verify-password', authMiddleware, async (req, res) => {
  try {
    const { password } = req.body;
    const user = await db.users.findOne({ _id: req.userId });
    if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });
    const valid = await bcrypt.compare(password, user.password);
    res.json({ valid });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao verificar senha.' });
  }
});

module.exports = router;