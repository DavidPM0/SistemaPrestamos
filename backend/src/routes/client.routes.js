const express = require('express');
const router = express.Router();
const clientController = require('../controllers/client.controller');
const { authMiddleware, roleMiddleware } = require('../middlewares/auth');

router.use(authMiddleware);

router.post('/', roleMiddleware(['ADMIN', 'COBRADOR']), clientController.createClient);
router.get('/', clientController.getClients);
router.get('/:id', clientController.getClientById);
router.put('/:id', roleMiddleware(['ADMIN', 'COBRADOR']), clientController.updateClient);
router.delete('/:id', roleMiddleware(['ADMIN', 'COBRADOR']), clientController.deleteClient);

module.exports = router;
