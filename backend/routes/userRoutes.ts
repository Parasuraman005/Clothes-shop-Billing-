import { Router } from 'express';
import { addUser, editUser, getUser, getUsers, removeUser } from '../controllers/userController.ts';
import { requireAuth, requirePermission } from '../middleware/authMiddleware.ts';

const router = Router();

router.get('/', requireAuth, requirePermission('users'), getUsers);
router.get('/:id', requireAuth, requirePermission('users'), getUser);
router.post('/', requireAuth, requirePermission('users', 'addUsers'), addUser);
router.put('/:id', requireAuth, requirePermission('users', 'editUsers'), editUser);
router.delete('/:id', requireAuth, requirePermission('users', 'deleteUsers'), removeUser);

export default router;
