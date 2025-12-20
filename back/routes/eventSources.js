import express from 'express';
import prisma from '../config/prisma.js';
import { authenticateToken } from '../middleware/auth.js';
import { NotFoundError } from '../utils/errors.js';

const router = express.Router();

/**
 * Criar fonte de evento (protegido por JWT)
 * POST /api/event-sources
 */
router.post('/event-sources', authenticateToken, async (req, res, next) => {
    try {
        console.log('📥 Recebendo requisição POST /event-sources');
        const { name, url, active } = req.body;

        const eventSource = await prisma.eventSource.create({
            data: {
                name,
                url,
                active: active !== undefined ? active : true
            }
        });

        console.log('✅ Fonte de evento criada com sucesso:', eventSource.id);
        res.status(201).json(eventSource);
    } catch (error) {
        console.error('❌ Erro ao criar fonte de evento:', error);
        next(error);
    }
});

/**
 * Listar todas as fontes de eventos (protegido por JWT)
 * GET /api/event-sources
 */
router.get('/event-sources', authenticateToken, async (req, res, next) => {
    try {
        console.log('📋 Recebendo requisição GET /event-sources');

        const where = {};

        // Filtro por busca no nome ou URL
        if (req.query.search) {
            where.OR = [
                { name: { contains: req.query.search } },
                { url: { contains: req.query.search } }
            ];
        }

        // Filtro por status ativo/inativo
        if (req.query.active !== undefined) {
            where.active = req.query.active === 'true';
        }

        const eventSources = await prisma.eventSource.findMany({
            where,
            orderBy: {
                name: 'asc'
            },
            include: {
                _count: {
                    select: { events: true }
                }
            }
        });

        console.log(`✅ ${eventSources.length} fontes de eventos encontradas`);
        res.status(200).json(eventSources);
    } catch (error) {
        console.error('❌ Erro ao listar fontes de eventos:', error);
        next(error);
    }
});

/**
 * Obter fonte de evento por ID (protegido por JWT)
 * GET /api/event-sources/:id
 */
router.get('/event-sources/:id', authenticateToken, async (req, res, next) => {
    try {
        const { id } = req.params;
        console.log(`📄 Recebendo requisição GET /event-sources/${id}`);

        const eventSource = await prisma.eventSource.findUnique({
            where: { id: parseInt(id) },
            include: {
                _count: {
                    select: { events: true }
                }
            }
        });

        if (!eventSource) {
            throw new NotFoundError('Fonte de evento não encontrada');
        }

        console.log('✅ Fonte de evento encontrada:', eventSource.id);
        res.status(200).json(eventSource);
    } catch (error) {
        console.error('❌ Erro ao buscar fonte de evento:', error);
        next(error);
    }
});

/**
 * Atualizar fonte de evento (protegido por JWT)
 * PUT /api/event-sources/:id
 */
router.put('/event-sources/:id', authenticateToken, async (req, res, next) => {
    try {
        const { id } = req.params;
        const { name, url, active } = req.body;
        console.log(`📝 Recebendo requisição PUT /event-sources/${id}`);

        // Verificar se fonte existe
        const existingSource = await prisma.eventSource.findUnique({
            where: { id: parseInt(id) }
        });

        if (!existingSource) {
            throw new NotFoundError('Fonte de evento não encontrada');
        }

        const dataToUpdate = {};
        if (name !== undefined) dataToUpdate.name = name;
        if (url !== undefined) dataToUpdate.url = url;
        if (active !== undefined) dataToUpdate.active = active;

        const eventSource = await prisma.eventSource.update({
            where: { id: parseInt(id) },
            data: dataToUpdate
        });

        console.log('✅ Fonte de evento atualizada com sucesso');
        res.status(200).json(eventSource);
    } catch (error) {
        console.error('❌ Erro ao atualizar fonte de evento:', error);
        next(error);
    }
});

/**
 * Deletar fonte de evento (protegido por JWT)
 * DELETE /api/event-sources/:id
 */
router.delete('/event-sources/:id', authenticateToken, async (req, res, next) => {
    try {
        const { id } = req.params;
        console.log(`🗑️ Recebendo requisição DELETE /event-sources/${id}`);

        // Verificar se fonte existe
        const eventSource = await prisma.eventSource.findUnique({
            where: { id: parseInt(id) }
        });

        if (!eventSource) {
            throw new NotFoundError('Fonte de evento não encontrada');
        }

        await prisma.eventSource.delete({
            where: { id: parseInt(id) }
        });

        console.log('✅ Fonte de evento deletada com sucesso');
        res.status(200).json({ message: 'Fonte de evento deletada com sucesso' });
    } catch (error) {
        console.error('❌ Erro ao deletar fonte de evento:', error);
        next(error);
    }
});

export default router;

