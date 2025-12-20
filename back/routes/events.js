import express from 'express';
import prisma from '../config/prisma.js';
import { authenticateToken } from '../middleware/auth.js';
import { fetchContentWithJina } from '../services/aiService.js';
import { extractEventsWithAI, translateEventDescriptionWithAI, generateEventSlug } from '../services/eventService.js';
import { processImageFromSource, extractImageFromSource } from '../services/imageService.js';
import multer from 'multer';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { s3Client } from '../config/s3.js';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });

const AWS_S3_BUCKET = process.env.AWS_S3_BUCKET;

/**
 * Buscar eventos de todas as fontes ativas (protegido por JWT)
 * POST /api/events/search
 */
router.post('/events/search', authenticateToken, async (req, res, next) => {
    try {
        console.log('🔍 Iniciando busca de eventos...');

        // Buscar todas as fontes de eventos ativas
        const sources = await prisma.eventSource.findMany({
            where: { active: true },
            orderBy: { name: 'asc' }
        });

        if (sources.length === 0) {
            return res.status(400).json({ 
                error: 'Nenhuma fonte de evento cadastrada. Cadastre fontes antes de buscar eventos.' 
            });
        }

        console.log(`📚 ${sources.length} fonte(s) encontrada(s)`);

        // Estatísticas
        const stats = {
            sourcesProcessed: 0,
            sourcesWithError: 0,
            eventsFound: 0,
            eventsNew: 0,
            eventsDuplicate: 0
        };

        // Processar cada fonte (com limite de concorrência)
        const CONCURRENCY_LIMIT = 3;
        const results = [];
        
        for (let i = 0; i < sources.length; i += CONCURRENCY_LIMIT) {
            const batch = sources.slice(i, i + CONCURRENCY_LIMIT);
            
            const batchResults = await Promise.allSettled(
                batch.map(async (source) => {
                    try {
                        console.log(`\n🎉 Processando fonte: ${source.name}`);
                        
                        // Buscar conteúdo usando Jina AI
                        const content = await fetchContentWithJina(source.url);
                        
                        if (!content || content.length < 100) {
                            console.warn(`⚠️ Conteúdo muito curto para ${source.name}`);
                            return { source, events: [], error: 'Conteúdo insuficiente' };
                        }

                        // Extrair eventos usando IA
                        const events = await extractEventsWithAI({
                            sourceUrl: source.url,
                            sourceName: source.name,
                            jinaContent: content,
                            limit: 10
                        });

                        return { source, events, error: null };
                    } catch (error) {
                        console.error(`❌ Erro ao processar ${source.name}:`, error.message);
                        return { source, events: [], error: error.message };
                    }
                })
            );

            results.push(...batchResults);
        }

        // Processar resultados e salvar no banco
        for (const result of results) {
            if (result.status === 'fulfilled') {
                const { source, events, error } = result.value;
                
                if (error) {
                    stats.sourcesWithError++;
                } else {
                    stats.sourcesProcessed++;
                }

                stats.eventsFound += events.length;
                
                console.log(`\n📋 [DEBUG] ====== PROCESSANDO ${events.length} EVENTOS DE ${source.name} ======`);
                
                // Mostrar estrutura do primeiro evento para debug
                if (events.length > 0) {
                    console.log(`📋 [DEBUG] Exemplo do primeiro evento extraído:`);
                    console.log(JSON.stringify(events[0], null, 2));
                }

                // Salvar eventos no banco (evitar duplicatas)
                for (const event of events) {
                    console.log(`\n🎫 [DEBUG] -------- EVENTO: ${event.name} --------`);
                    
                    try {
                        // Normalizar URL do evento
                        let eventUrl = event.url;
                        console.log(`   📌 [DEBUG] URL original: ${event.url}`);
                        if (eventUrl && !eventUrl.startsWith('http')) {
                            const sourceUrlObj = new URL(source.url);
                            eventUrl = `${sourceUrlObj.origin}${eventUrl.startsWith('/') ? '' : '/'}${eventUrl}`;
                        }

                        // Verificar se já existe pela URL
                        const existingEvent = await prisma.event.findUnique({
                            where: { originalUrl: eventUrl }
                        });

                        if (existingEvent) {
                            console.log(`   ⏭️ [SKIP] Evento já existe no banco (ID: ${existingEvent.id})`);
                            stats.eventsDuplicate++;
                            continue;
                        }
                        
                        console.log(`   ✨ [NOVO] Evento novo! Processando imagem...`);

                        // Baixar e fazer upload da imagem
                        let coverImageUrl = null;
                        console.log(`\n   🖼️ ====== PROCESSANDO IMAGEM ======`);
                        console.log(`   🖼️ Evento: ${event.name}`);
                        console.log(`   🖼️ URL do evento: ${eventUrl}`);
                        
                        try {
                            // A função extractImageFromSource agora tenta múltiplas estratégias:
                            // 1. HTTP direto para og:image
                            // 2. Jina AI Reader para bypassar proteções anti-bot
                            // 3. Markdown fornecido
                            const extractedImageUrl = await extractImageFromSource(eventUrl);
                            
                            if (extractedImageUrl) {
                                console.log(`   ✅ Imagem encontrada: ${extractedImageUrl}`);
                                // Fazer download e upload para S3
                                coverImageUrl = await processImageFromSource(extractedImageUrl);
                                console.log(`   📸 Upload para S3 concluído: ${coverImageUrl}`);
                            } else if (event.imageUrl) {
                                // Fallback: usar imageUrl retornada pela IA
                                console.log(`   🔄 Fallback: Usando imageUrl da IA: ${event.imageUrl}`);
                                let imageUrlToProcess = event.imageUrl;
                                if (!imageUrlToProcess.startsWith('http')) {
                                    const sourceUrlObj = new URL(source.url);
                                    imageUrlToProcess = `${sourceUrlObj.origin}${imageUrlToProcess.startsWith('/') ? '' : '/'}${imageUrlToProcess}`;
                                    console.log(`   🔄 URL normalizada: ${imageUrlToProcess}`);
                                }
                                coverImageUrl = await processImageFromSource(imageUrlToProcess);
                                console.log(`   📸 Upload para S3 (fallback) concluído: ${coverImageUrl}`);
                            } else {
                                console.log(`   ⚠️ Nenhuma imagem disponível para este evento`);
                            }
                        } catch (imgError) {
                            console.warn(`   ❌ Erro ao processar imagem: ${imgError.message}`);
                            
                            // Última tentativa: imageUrl da IA
                            if (event.imageUrl) {
                                try {
                                    console.log(`   🔄 Última tentativa: imageUrl da IA: ${event.imageUrl}`);
                                    let imageUrlToProcess = event.imageUrl;
                                    if (!imageUrlToProcess.startsWith('http')) {
                                        const sourceUrlObj = new URL(source.url);
                                        imageUrlToProcess = `${sourceUrlObj.origin}${imageUrlToProcess.startsWith('/') ? '' : '/'}${imageUrlToProcess}`;
                                    }
                                    coverImageUrl = await processImageFromSource(imageUrlToProcess);
                                    console.log(`   📸 Upload para S3 (última tentativa) concluído: ${coverImageUrl}`);
                                } catch (lastError) {
                                    console.warn(`   ❌ Falha na última tentativa: ${lastError.message}`);
                                }
                            }
                        }
                        console.log(`   🖼️ ====== FIM PROCESSAMENTO IMAGEM ======\n`);

                        // Gerar traduções do evento
                        const translations = await translateEventDescriptionWithAI({
                            originalName: event.name,
                            originalDescription: event.description || 'Sem descrição disponível',
                            originalLanguage: 'pt'
                        });

                        // Criar evento com traduções
                        const newEvent = await prisma.event.create({
                            data: {
                                eventSourceId: source.id,
                                originalName: event.name,
                                eventDate: new Date(event.eventDate),
                                address: event.address,
                                city: event.city,
                                state: event.state,
                                country: event.country || 'Brasil',
                                originalUrl: eventUrl,
                                coverImage: coverImageUrl,
                                status: 'DRAFT',
                                featured: false,
                                translations: {
                                    create: [
                                        {
                                            language: 'pt',
                                            name: translations.pt.name,
                                            description: translations.pt.description,
                                            slug: `pt/${generateEventSlug(translations.pt.name)}`
                                        },
                                        {
                                            language: 'en',
                                            name: translations.en.name,
                                            description: translations.en.description,
                                            slug: `en/${generateEventSlug(translations.en.name)}`
                                        },
                                        {
                                            language: 'es',
                                            name: translations.es.name,
                                            description: translations.es.description,
                                            slug: `es/${generateEventSlug(translations.es.name)}`
                                        }
                                    ]
                                }
                            }
                        });

                        stats.eventsNew++;
                        console.log(`   ✅ Novo evento salvo (ID: ${newEvent.id}): ${event.name.substring(0, 50)}...`);
                    } catch (error) {
                        // Erro de constraint unique (duplicata)
                        if (error.code === 'P2002') {
                            stats.eventsDuplicate++;
                            console.log(`   🔄 Duplicado ignorado: ${event.url}`);
                        } else {
                            console.error(`   ❌ Erro ao salvar evento "${event.name}":`, error.message);
                        }
                    }
                }
            } else {
                stats.sourcesWithError++;
            }
        }

        console.log(`\n✅ Busca de eventos concluída!`);
        console.log(`   📊 Fontes processadas: ${stats.sourcesProcessed}/${sources.length}`);
        console.log(`   🎉 Eventos encontrados: ${stats.eventsFound}`);
        console.log(`   ✨ Novos eventos: ${stats.eventsNew}`);
        console.log(`   🔄 Duplicados ignorados: ${stats.eventsDuplicate}`);

        res.status(200).json({
            message: `${stats.eventsNew} novos eventos foram adicionados!`,
            stats,
            status: 'completed'
        });
    } catch (error) {
        console.error('❌ Erro ao buscar eventos:', error);
        next(error);
    }
});

/**
 * Listar eventos com filtros e paginação
 * GET /api/events?page=1&limit=20&status=PUBLISHED&city=São Paulo&lang=pt
 */
router.get('/events', async (req, res, next) => {
    try {
        const {
            page = 1,
            limit = 20,
            status,
            city,
            country,
            featured,
            startDate,
            endDate,
            lang = 'pt'
        } = req.query;

        const where = {};

        if (status) where.status = status;
        if (city) where.city = { contains: city };
        if (country) where.country = { contains: country };
        if (featured !== undefined) where.featured = featured === 'true';
        if (startDate || endDate) {
            where.eventDate = {};
            if (startDate) where.eventDate.gte = new Date(startDate);
            if (endDate) where.eventDate.lte = new Date(endDate);
        }

        const skip = (parseInt(page) - 1) * parseInt(limit);
        const take = parseInt(limit);

        const [events, total] = await Promise.all([
            prisma.event.findMany({
                where,
                skip,
                take,
                orderBy: { eventDate: 'asc' },
                include: {
                    translations: {
                        where: { language: lang }
                    },
                    eventSource: true
                }
            }),
            prisma.event.count({ where })
        ]);

        // Formatar resposta com tradução no nível raiz
        const formattedEvents = events.map(event => {
            const translation = event.translations[0];
            return {
                id: event.id,
                originalName: event.originalName,
                eventDate: event.eventDate,
                address: event.address,
                city: event.city,
                state: event.state,
                country: event.country,
                originalUrl: event.originalUrl,
                coverImage: event.coverImage,
                status: event.status,
                featured: event.featured,
                createdAt: event.createdAt,
                updatedAt: event.updatedAt,
                eventSource: event.eventSource,
                // Campos traduzidos
                name: translation?.name || event.originalName,
                description: translation?.description,
                slug: translation?.slug
            };
        });

        res.json({
            events: formattedEvents,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                pages: Math.ceil(total / parseInt(limit))
            }
        });
    } catch (error) {
        next(error);
    }
});

/**
 * Obter evento por ID
 * GET /api/events/:id?lang=pt
 */
router.get('/events/:id', async (req, res, next) => {
    try {
        const { id } = req.params;
        const { lang = 'pt' } = req.query;

        const event = await prisma.event.findUnique({
            where: { id: parseInt(id) },
            include: {
                translations: true,
                eventSource: true
            }
        });

        if (!event) {
            return res.status(404).json({ error: 'Evento não encontrado' });
        }

        // Encontrar tradução específica
        const translation = event.translations.find(t => t.language === lang);

        const response = {
            ...event,
            name: translation?.name || event.originalName,
            description: translation?.description,
            slug: translation?.slug,
            translations: event.translations
        };

        res.json(response);
    } catch (error) {
        next(error);
    }
});

/**
 * Obter evento por slug
 * GET /api/events/:lang/:slug
 */
router.get('/events/:lang/:slug', async (req, res, next) => {
    try {
        const { lang, slug } = req.params;
        const fullSlug = `${lang}/${slug}`;

        const translation = await prisma.eventTranslation.findUnique({
            where: { slug: fullSlug },
            include: {
                event: {
                    include: {
                        translations: true,
                        eventSource: true
                    }
                }
            }
        });

        if (!translation) {
            return res.status(404).json({ error: 'Evento não encontrado' });
        }

        const event = translation.event;

        const response = {
            ...event,
            name: translation.name,
            description: translation.description,
            slug: translation.slug,
            translations: event.translations
        };

        res.json(response);
    } catch (error) {
        next(error);
    }
});

/**
 * Criar evento manualmente
 * POST /api/events
 */
router.post('/events', authenticateToken, upload.single('coverImage'), async (req, res, next) => {
    try {
        const {
            originalName,
            eventDate,
            address,
            city,
            state,
            country,
            originalUrl,
            status,
            featured,
            // Campos de tradução
            name,
            description,
            slug,
            language
        } = req.body;

        // Upload da imagem se houver
        let coverImageUrl = null;
        if (req.file) {
            const fileName = `events/${Date.now()}-${req.file.originalname}`;
            const uploadParams = {
                Bucket: AWS_S3_BUCKET,
                Key: fileName,
                Body: req.file.buffer,
                ContentType: req.file.mimetype
            };

            await s3Client.send(new PutObjectCommand(uploadParams));
            coverImageUrl = `https://${AWS_S3_BUCKET}.s3.amazonaws.com/${fileName}`;
        }

        const event = await prisma.event.create({
            data: {
                originalName: originalName || name,
                eventDate: new Date(eventDate),
                address,
                city,
                state,
                country: country || 'Brasil',
                originalUrl,
                coverImage: coverImageUrl,
                status: status || 'DRAFT',
                featured: featured === 'true' || featured === true,
                // Criar tradução se fornecida
                translations: (name && description && slug && language) ? {
                    create: {
                        language,
                        name,
                        description,
                        slug
                    }
                } : undefined
            },
            include: {
                translations: true
            }
        });

        res.status(201).json(event);
    } catch (error) {
        next(error);
    }
});

/**
 * Atualizar evento
 * PUT /api/events/:id
 */
router.put('/events/:id', authenticateToken, upload.single('coverImage'), async (req, res, next) => {
    try {
        const { id } = req.params;
        const {
            originalName,
            eventDate,
            address,
            city,
            state,
            country,
            originalUrl,
            status,
            featured,
            oldImage,
            // Campos de tradução
            name,
            description,
            slug,
            language
        } = req.body;

        const updateData = {};

        if (originalName) updateData.originalName = originalName;
        if (eventDate) updateData.eventDate = new Date(eventDate);
        if (address !== undefined) updateData.address = address;
        if (city) updateData.city = city;
        if (state !== undefined) updateData.state = state;
        if (country) updateData.country = country;
        if (originalUrl) updateData.originalUrl = originalUrl;
        if (status) updateData.status = status;
        if (featured !== undefined) updateData.featured = featured === 'true' || featured === true;

        // Upload de nova imagem se houver
        if (req.file) {
            const fileName = `events/${Date.now()}-${req.file.originalname}`;
            const uploadParams = {
                Bucket: AWS_S3_BUCKET,
                Key: fileName,
                Body: req.file.buffer,
                ContentType: req.file.mimetype
            };

            await s3Client.send(new PutObjectCommand(uploadParams));
            updateData.coverImage = `https://${AWS_S3_BUCKET}.s3.amazonaws.com/${fileName}`;
        }

        const event = await prisma.event.update({
            where: { id: parseInt(id) },
            data: updateData,
            include: {
                translations: true
            }
        });

        // Atualizar ou criar tradução se fornecida
        if (language) {
            console.log(`🔄 Atualizando tradução [${language}]:`, { name, description, slug });
            
            // Buscar tradução existente para preservar valores não fornecidos
            const existingTranslation = await prisma.eventTranslation.findUnique({
                where: {
                    eventId_language: {
                        eventId: parseInt(id),
                        language
                    }
                }
            });

            const translationData = {
                name: name !== undefined ? name : (existingTranslation?.name || ''),
                description: description !== undefined ? description : (existingTranslation?.description || ''),
                slug: slug !== undefined ? slug : (existingTranslation?.slug || '')
            };

            console.log(`📝 Dados da tradução a salvar:`, translationData);

            await prisma.eventTranslation.upsert({
                where: {
                    eventId_language: {
                        eventId: parseInt(id),
                        language
                    }
                },
                update: translationData,
                create: {
                    eventId: parseInt(id),
                    language,
                    ...translationData
                }
            });

            console.log(`✅ Tradução [${language}] salva com sucesso`);

            // Recarregar evento com traduções atualizadas
            const updatedEvent = await prisma.event.findUnique({
                where: { id: parseInt(id) },
                include: {
                    translations: true
                }
            });

            return res.json(updatedEvent);
        }

        res.json(event);
    } catch (error) {
        next(error);
    }
});

/**
 * Deletar evento
 * DELETE /api/events/:id
 */
router.delete('/events/:id', authenticateToken, async (req, res, next) => {
    try {
        const { id } = req.params;

        await prisma.event.delete({
            where: { id: parseInt(id) }
        });

        res.json({ message: 'Evento deletado com sucesso' });
    } catch (error) {
        next(error);
    }
});

/**
 * Gerar traduções para um evento
 * POST /api/events/:id/generate-translations
 */
router.post('/events/:id/generate-translations', authenticateToken, async (req, res, next) => {
    try {
        const { id } = req.params;
        const { originalLanguage, name, description } = req.body;

        const event = await prisma.event.findUnique({
            where: { id: parseInt(id) }
        });

        if (!event) {
            return res.status(404).json({ error: 'Evento não encontrado' });
        }

        // Gerar traduções
        const translations = await translateEventDescriptionWithAI({
            originalName: name,
            originalDescription: description,
            originalLanguage: originalLanguage || 'pt'
        });

        // Atualizar ou criar traduções
        for (const [lang, data] of Object.entries(translations)) {
            await prisma.eventTranslation.upsert({
                where: {
                    eventId_language: {
                        eventId: parseInt(id),
                        language: lang
                    }
                },
                update: {
                    name: data.name,
                    description: data.description,
                    slug: `${lang}/${generateEventSlug(data.name)}`
                },
                create: {
                    eventId: parseInt(id),
                    language: lang,
                    name: data.name,
                    description: data.description,
                    slug: `${lang}/${generateEventSlug(data.name)}`
                }
            });
        }

        res.json({
            success: true,
            translations
        });
    } catch (error) {
        next(error);
    }
});

export default router;

