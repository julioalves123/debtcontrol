const Datastore = require('nedb-promises');
const path = require('path');

const db = {
  users: Datastore.create({ 
    filename: path.join(__dirname, 'data', 'users.db'), 
    autoload: true 
  }),
  expenses: Datastore.create({ 
    filename: path.join(__dirname, 'data', 'expenses.db'), 
    autoload: true 
  }),
  payments: Datastore.create({ 
    filename: path.join(__dirname, 'data', 'payments.db'), 
    autoload: true 
  }),
  notifications: Datastore.create({ 
    filename: path.join(__dirname, 'data', 'notifications.db'), 
    autoload: true 
  })
};

// Criar índices únicos
db.users.ensureIndex({ fieldName: 'username', unique: true });
db.users.ensureIndex({ fieldName: 'email', unique: true });

module.exports = db;