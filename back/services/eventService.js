import https from 'https';
import { fetchContentWithJina } from './aiService.js';

/**
 * Gera um slug amigável para URLs a partir de um texto
 * @param {string} text - Texto para converter em slug
 * @returns {string} - Slug amigável
 */
export function generateEventSlug(text) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Remove acentos
    .replace(/[^a-z0-9\s-]/g, '') // Remove caracteres especiais
    .trim()
    .replace(/\s+/g, '-') // Substitui espaços por hífens
    .replace(/-+/g, '-') // Remove hífens duplicados
    .substring(0, 100); // Limita tamanho
}

/**
 * Extrai lista de eventos de um conteúdo usando IA
 * @param {Object} params - Parâmetros
 * @param {string} params.sourceUrl - URL da fonte
 * @param {string} params.sourceName - Nome da fonte
 * @param {string} params.jinaContent - Conteúdo extraído pelo Jina
 * @param {number} params.limit - Limite de eventos a extrair (padrão: 10)
 * @returns {Promise<Array>} - Array de eventos extraídos
 */
export async function extractEventsWithAI({ sourceUrl, sourceName, jinaContent, limit = 10 }) {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    throw new Error('OPENAI_API_KEY não configurada no .env');
  }

  // Limita o tamanho do conteúdo para não estourar tokens
  const contentPreview = jinaContent.substring(0, 8000);

  const prompt = `Você é um especialista em extração de dados de eventos de música eletrônica.

FONTE: ${sourceName} (${sourceUrl})

CONTEÚDO DA PÁGINA:
${contentPreview}

TAREFA:
Você é um especialista em curadoria de eventos de música eletrônica. Sua missão é analisar o conteúdo fornecido e extrair APENAS eventos que pertençam ao gênero de música eletrônica e suas subvertentes (Techno, House, EDM, Psytrance, Drum and Bass, Hardstyle, etc.).

CRITÉRIOS DE FILTRAGEM (MUITO IMPORTANTE):
1. INCLUA eventos com: DJs internacionais conhecidos (ex: Martin Garrix, Tiësto, Alok, Vintage Culture), termos como "DJ Set", "Open Air", "Mainstage", "Rave", "Núcleo", "Techno", "Prog".
2. EXCLUA terminantemente: Sertanejo, Pagode, Rock, MPB, Forró, Axé, Palestras e Eventos Corporativos. Se um evento for "Open Format" mas o foco for Funk/Sertanejo, ignore.

LISTA DE AUTORIDADE (MÚSICA ELETRÔNICA):
- Artistas Mainstream/EDM: Martin Garrix, Alok, Vintage Culture, David Guetta, Tiësto, Armin van Buuren, Steve Aoki, Afrojack, Dubdogz, Cat Dealers, Liu, KVSH.
- Artistas Underground/Techno/House: Charlotte de Witte, Amelie Lens, Carl Cox, Solomun, Boris Brejcha, ANNA, Eli Iwasa, Victor Ruiz, Mochakk, Maz, Antdot.
- Festas e Labels (Brasil): Só Track Boa, Elrow, Tomorrowland Brasil, Time Warp, XXXperience, Universo Paralello, Warung Tour, Green Valley, Laroc, Ame, Mamba Negra, Gop Tun, Carlos Capslock, ODD, Surreal Park.
- Termos de Gênero: Techno, House Music, Progressive, Psytrance, Full On, Tech House, Melodic, Deep House, Drum 'n' Bass, Hardstyle, Minimal, Eletro.

Para cada evento encontrado, extraia:
- name: Nome do evento (obrigatório)
- eventDate: Data do evento no formato ISO 8601 (YYYY-MM-DDTHH:mm:ss) (obrigatório)
- address: Endereço completo (opcional)
- city: Cidade (obrigatório)
- state: Estado/Província (opcional)
- country: País (obrigatório, padrão "Brasil" se não especificado)
- url: URL específica do evento (preferencialmente completa, ou relativa ao domínio da fonte)
- description: Descrição longa do evento extraída EXATAMENTE como está na página (sem melhorias, sem resumos, texto original completo)
- imageUrl: URL COMPLETA da imagem de capa/divulgação do evento (MUITO IMPORTANTE - veja instruções abaixo)

INSTRUÇÕES PARA CAPTURA DE IMAGEM (MUITO IMPORTANTE):
1. Procure por URLs de imagem no conteúdo. Geralmente terminam em .jpg, .jpeg, .png, .webp
2. Procure em meta tags como og:image, twitter:image
3. Procure em elementos como <img src="..."> ou background-image
4. Prefira imagens grandes/de alta qualidade (evite thumbnails pequenos como 100x100)
5. A URL deve ser COMPLETA começando com https:// ou http://
6. Se a URL for relativa (ex: /images/evento.jpg), converta para URL completa usando o domínio da fonte: ${sourceUrl}
7. Evite logos, ícones e imagens genéricas - busque a imagem do FLYER/BANNER do evento
8. Se não encontrar imagem válida, retorne null para imageUrl

IMPORTANTE:
- Extraia NO MÁXIMO ${limit} eventos
- A descrição deve ser o texto ORIGINAL e COMPLETO da página, sem modificações ou melhorias
- Se não houver eventos, retorne array vazio
- Retorne apenas eventos futuros (não passados)
- Se a data não incluir hora, use 20:00:00 como padrão
- URLs podem ser relativas (ex: /evento/nome-evento) ou completas
- SEMPRE tente encontrar a imageUrl - é muito importante para a visualização

FORMATO DE RESPOSTA (JSON):
{
  "events": [
    {
      "name": "Nome do Evento",
      "eventDate": "2024-12-25T20:00:00",
      "address": "Rua Exemplo, 123",
      "city": "São Paulo",
      "state": "SP",
      "country": "Brasil",
      "url": "https://exemplo.com/evento/nome-evento",
      "description": "Descrição original completa extraída da página...",
      "imageUrl": "https://exemplo.com/imagem.jpg"
    }
  ]
}

Retorne APENAS o JSON, sem texto adicional.`;

  return new Promise((resolve, reject) => {
    const postData = JSON.stringify({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: 'Você é um especialista em extração de dados estruturados de páginas web. Sempre responda em JSON válido.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      temperature: 0.3, // Baixa para ser mais preciso
      max_completion_tokens: 3000
    });

    const options = {
      hostname: 'api.openai.com',
      port: 443,
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'Content-Length': Buffer.byteLength(postData)
      }
    };

    console.log(`🤖 Extraindo eventos de ${sourceName}...`);

    const req = https.request(options, (res) => {
      let data = '';

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        try {
          if (res.statusCode !== 200) {
            console.error('❌ OpenAI error:', data);
            reject(new Error(`OpenAI retornou status ${res.statusCode}`));
            return;
          }

          const response = JSON.parse(data);
          const content = response.choices[0].message.content;

          // Remove marcadores de código markdown se houver
          let jsonString = content
            .replace(/```json\n?/g, '')
            .replace(/```\n?/g, '')
            .trim();

          const result = JSON.parse(jsonString);

          if (!result.events || !Array.isArray(result.events)) {
            console.warn('⚠️ Resposta da IA não contém array de eventos');
            console.log('📄 [DEBUG] Conteúdo bruto da resposta da IA:');
            console.log(jsonString.substring(0, 500));
            resolve([]);
            return;
          }

          console.log(`✅ ${result.events.length} evento(s) extraído(s) pela IA`);
          
          // Log de cada evento para debug
          result.events.forEach((evt, idx) => {
            console.log(`   📝 Evento ${idx + 1}: ${evt.name}`);
            console.log(`      📍 Local: ${evt.city}, ${evt.country}`);
            console.log(`      🔗 URL: ${evt.url || 'N/A'}`);
            console.log(`      🖼️ imageUrl: ${evt.imageUrl || '❌ NÃO ENCONTRADA'}`);
          });
          
          resolve(result.events);
        } catch (error) {
          console.error('❌ Erro ao processar resposta da IA:', error);
          reject(error);
        }
      });
    });

    req.on('error', (error) => {
      console.error('❌ Erro na requisição OpenAI:', error);
      reject(error);
    });

    req.write(postData);
    req.end();
  });
}

/**
 * Traduz descrição de evento para múltiplos idiomas
 * @param {Object} params - Parâmetros
 * @param {string} params.originalName - Nome original do evento
 * @param {string} params.originalDescription - Descrição original
 * @param {string} params.originalLanguage - Idioma original ("pt", "en" ou "es")
 * @returns {Promise<Object>} - {pt: {...}, en: {...}, es: {...}}
 */
export async function translateEventDescriptionWithAI({ originalName, originalDescription, originalLanguage = 'pt' }) {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    throw new Error('OPENAI_API_KEY não configurada no .env');
  }

  const targetLanguages = ['pt', 'en', 'es'].filter(lang => lang !== originalLanguage);

  const prompt = `Você é um tradutor profissional especializado em eventos de música eletrônica.

IDIOMA ORIGINAL: ${originalLanguage}

NOME DO EVENTO:
${originalName}

DESCRIÇÃO ORIGINAL:
${originalDescription}

TAREFA:
Traduza fielmente o nome e a descrição do evento para os idiomas: ${targetLanguages.join(', ').toUpperCase()}.

IMPORTANTE:
- Faça uma tradução FIEL e PRECISA do conteúdo original
- NÃO adicione informações extras
- NÃO melhore ou enriqueça o conteúdo
- Mantenha a mesma estrutura e formatação
- Preserve URLs, nomes próprios e termos técnicos

FORMATO DE RESPOSTA (JSON):
{
  "${originalLanguage}": {
    "name": "${originalName}",
    "description": "${originalDescription}"
  },
  ${targetLanguages.map(lang => `"${lang}": {
    "name": "Nome traduzido para ${lang}",
    "description": "Descrição traduzida para ${lang}"
  }`).join(',\n  ')}
}

Retorne APENAS o JSON, sem texto adicional.`;

  return new Promise((resolve, reject) => {
    const postData = JSON.stringify({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: 'Você é um tradutor profissional. Sempre responda em JSON válido com traduções fiéis ao original.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      temperature: 0.3,
      max_completion_tokens: 3000
    });

    const options = {
      hostname: 'api.openai.com',
      port: 443,
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'Content-Length': Buffer.byteLength(postData)
      }
    };

    console.log('🤖 Traduzindo evento para múltiplos idiomas...');

    const req = https.request(options, (res) => {
      let data = '';

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        try {
          if (res.statusCode !== 200) {
            console.error('❌ OpenAI error:', data);
            reject(new Error(`OpenAI retornou status ${res.statusCode}`));
            return;
          }

          const response = JSON.parse(data);
          const content = response.choices[0].message.content;

          // Remove marcadores de código markdown se houver
          let jsonString = content
            .replace(/```json\n?/g, '')
            .replace(/```\n?/g, '')
            .trim();

          const translations = JSON.parse(jsonString);

          console.log('✅ Traduções geradas com sucesso');
          resolve(translations);
        } catch (error) {
          console.error('❌ Erro ao processar resposta da IA:', error);
          reject(error);
        }
      });
    });

    req.on('error', (error) => {
      console.error('❌ Erro na requisição OpenAI:', error);
      reject(error);
    });

    req.write(postData);
    req.end();
  });
}

