const express = require('express');
const router = express.Router();
const db = require('../database');
const { authMiddleware } = require('./middleware');

router.use(authMiddleware);

router.get('/', async (req, res) => {
  try {
    const notifs = await db.notifications.find({ to_username: req.username }).sort({ created_at: -1 });
    res.json({ notifications: notifs.map(n => ({ ...n, id: n._id })) });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar notificações.' });
  }
});

router.get('/unread-count', async (req, res) => {
  try {
    const count = await db.notifications.count({ to_username: req.username, read: false });
    res.json({ count });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao contar notificações.' });
  }
});

router.patch('/read-all', async (req, res) => {
  try {
    await db.notifications.update({ to_username: req.username }, { $set: { read: true } }, { multi: true });
    res.json({ message: 'ok' });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao marcar notificações.' });
  }
});

router.patch('/:id/read', async (req, res) => {
  try {
    await db.notifications.update({ _id: req.params.id, to_username: req.username }, { $set: { read: true } });
    res.json({ message: 'ok' });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao marcar notificação.' });
  }
});

module.exports = router;