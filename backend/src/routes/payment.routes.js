const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/payment.controller');
const { authMiddleware, roleMiddleware } = require('../middlewares/auth');

router.use(authMiddleware);

router.post('/', roleMiddleware(['ADMIN', 'COBRADOR']), paymentController.addPayment);
router.get('/', paymentController.getPayments);
router.get('/:id', paymentController.getPaymentById);
router.put('/:id', roleMiddleware(['ADMIN', 'COBRADOR']), paymentController.updatePayment);
router.delete('/:id', roleMiddleware(['ADMIN', 'COBRADOR']), paymentController.deletePayment);

module.exports = router;
