import https from 'https';
import http from 'http';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { s3Client } from '../config/s3.js';
import { getPlaceholderImageUrl } from '../utils/imagePlaceholder.js';

const AWS_S3_BUCKET = process.env.AWS_S3_BUCKET;
const JINA_API_KEY = process.env.JINA_API_KEY; // Opcional, mas recomendado para melhor performance
const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];

// Palavras-chave que indicam logos/branding (para filtrar)
const LOGO_KEYWORDS = ['logo', 'brand', 'cropped', 'icon', 'favicon', 'avatar', 'thumbnail-', '-96x96', '-48x48', '-32x32'];

// Blacklist de padrões de URL específicos conhecidos
const URL_BLACKLIST = [
  /cropped-.*-removebg-preview/i, // Padrão do edm.com
  /logo.*\.(png|jpg|jpeg|svg)/i,
  /favicon/i,
  /icon.*\.(png|jpg|jpeg|svg)/i,
];

/**
 * Valida se uma URL de imagem parece ser um logo/branding
 * @param {string} imageUrl - URL da imagem
 * @returns {boolean} - true se parece ser logo, false caso contrário
 */
function isLikelyLogo(imageUrl) {
  if (!imageUrl) return true;

  const urlLower = imageUrl.toLowerCase();

  // Verificar blacklist de padrões
  for (const pattern of URL_BLACKLIST) {
    if (pattern.test(imageUrl)) {
      console.log(`   🚫 URL bloqueada por padrão: ${imageUrl}`);
      return true;
    }
  }

  // Verificar palavras-chave suspeitas
  for (const keyword of LOGO_KEYWORDS) {
    if (urlLower.includes(keyword)) {
      console.log(`   🚫 URL parece ser logo (contém "${keyword}"): ${imageUrl}`);
      return true;
    }
  }

  // Verificar dimensões suspeitas no nome do arquivo (ex: -300x114.png)
  const dimensionMatch = imageUrl.match(/-(\d+)x(\d+)\.(png|jpg|jpeg|webp)$/i);
  if (dimensionMatch) {
    const width = parseInt(dimensionMatch[1]);
    const height = parseInt(dimensionMatch[2]);
    const ratio = width / height;

    // Logos geralmente são muito largos ou muito altos (ratio muito alto ou muito baixo)
    // ou muito pequenos
    if (width < 200 || height < 200 || ratio > 5 || ratio < 0.2) {
      console.log(`   🚫 Dimensões suspeitas (${width}x${height}): ${imageUrl}`);
      return true;
    }
  }

  return false;
}

/**
 * Extrai todas as URLs de og:image do HTML e retorna a melhor (não-logo)
 * @param {string} html - HTML da página
 * @param {string} baseUrl - URL base para resolver URLs relativas
 * @returns {string|null} - URL da melhor imagem ou null se não encontrada
 */
export function extractOgImage(html, baseUrl) {
  try {
    console.log(`   🔍 [extractOgImage] Buscando og:image no HTML (${html.length} chars)...`);
    
    // Debug: mostrar primeiros 500 chars do HTML para verificar estrutura
    const htmlPreview = html.substring(0, 500).replace(/\n/g, ' ').trim();
    console.log(`   🔍 [extractOgImage] Preview HTML: ${htmlPreview}...`);
    
    // Buscar todas as ocorrências de og:image
    const patterns = [
      /<meta\s+property=["']og:image["']\s+content=["']([^"']+)["']/gi,
      /<meta\s+content=["']([^"']+)["']\s+property=["']og:image["']/gi,
      /<meta\s+name=["']og:image["']\s+content=["']([^"']+)["']/gi,
    ];

    const foundImages = [];

    for (const pattern of patterns) {
      const matches = [...html.matchAll(pattern)];
      console.log(`   🔍 [extractOgImage] Padrão encontrou ${matches.length} match(es)`);
      for (const match of matches) {
        const imageUrl = match[1]?.trim();
        console.log(`   🔍 [extractOgImage] Match encontrado: ${imageUrl}`);
        if (imageUrl) {
          const resolvedUrl = resolveUrl(imageUrl, baseUrl);
          if (resolvedUrl) {
            foundImages.push(resolvedUrl);
          }
        }
      }
    }

    console.log(`   🔍 [extractOgImage] Total de imagens encontradas: ${foundImages.length}`);

    if (foundImages.length === 0) {
      // Tentar busca alternativa por qualquer meta tag og:image
      const simpleMatch = html.match(/og:image.*?content=["']([^"']+)["']/i);
      if (simpleMatch) {
        console.log(`   🔍 [extractOgImage] Busca alternativa encontrou: ${simpleMatch[1]}`);
        return resolveUrl(simpleMatch[1], baseUrl);
      }
      console.log(`   ⚠️ [extractOgImage] Nenhuma og:image encontrada`);
      return null;
    }

    // Se houver apenas uma, retornar (mas validar se não é logo)
    if (foundImages.length === 1) {
      const url = foundImages[0];
      if (isLikelyLogo(url)) {
        console.log(`   ⚠️  Única imagem encontrada parece ser logo, mas será usada: ${url}`);
        // Mesmo sendo logo, retornar se for a única opção
        return url;
      }
      return url;
    }

    // Se houver múltiplas, filtrar logos e escolher a melhor
    console.log(`   📋 Encontradas ${foundImages.length} imagens og:image`);
    
    const validImages = foundImages.filter(url => !isLikelyLogo(url));
    
    if (validImages.length > 0) {
      // Retornar a primeira imagem válida (não-logo)
      console.log(`   ✅ Escolhida imagem válida: ${validImages[0]}`);
      return validImages[0];
    }

    // Se todas parecem ser logos, retornar a primeira mesmo assim
    console.log(`   ⚠️  Todas as imagens parecem ser logos, usando a primeira: ${foundImages[0]}`);
    return foundImages[0];
  } catch (error) {
    console.error('❌ Erro ao extrair og:image:', error.message);
    return null;
  }
}

/**
 * Extrai a primeira imagem válida do markdown (filtrando logos)
 * @param {string} markdown - Conteúdo em markdown
 * @param {string} baseUrl - URL base para resolver URLs relativas
 * @returns {string|null} - URL da primeira imagem válida ou null se não encontrada
 */
export function extractImageFromMarkdown(markdown, baseUrl) {
  try {
    // Padrões para imagens em markdown: ![alt](url) ou ![alt](url "title")
    const patterns = [
      /!\[([^\]]*)\]\(([^)]+)\)/g, // ![alt](url)
      /<img[^>]+src=["']([^"']+)["']/gi, // <img src="url">
    ];

    const foundImages = [];

    for (const pattern of patterns) {
      const matches = [...markdown.matchAll(pattern)];
      for (const match of matches) {
        const imageUrl = match[2] || match[1]; // Segundo grupo para markdown, primeiro para HTML
        if (imageUrl) {
          const resolvedUrl = resolveUrl(imageUrl.trim(), baseUrl);
          if (resolvedUrl) {
            foundImages.push(resolvedUrl);
          }
        }
      }
    }

    if (foundImages.length === 0) {
      return null;
    }

    // Filtrar logos e retornar primeira imagem válida
    const validImages = foundImages.filter(url => !isLikelyLogo(url));
    
    if (validImages.length > 0) {
      console.log(`   ✅ Imagem válida encontrada no markdown: ${validImages[0]}`);
      return validImages[0];
    }

    // Se todas parecem ser logos, retornar a primeira mesmo assim
    console.log(`   ⚠️  Todas as imagens do markdown parecem ser logos, usando a primeira: ${foundImages[0]}`);
    return foundImages[0];
  } catch (error) {
    console.error('❌ Erro ao extrair imagem do markdown:', error.message);
    return null;
  }
}

/**
 * Resolve URL relativa para absoluta
 * @param {string} url - URL (pode ser relativa ou absoluta)
 * @param {string} baseUrl - URL base
 * @returns {string} - URL absoluta
 */
function resolveUrl(url, baseUrl) {
  if (!url) return null;
  
  // Se já é absoluta, retornar como está
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }

  // Se começa com //, adicionar protocolo
  if (url.startsWith('//')) {
    try {
      const base = new URL(baseUrl);
      return `${base.protocol}${url}`;
    } catch {
      return `https:${url}`;
    }
  }

  // Resolver URL relativa
  try {
    return new URL(url, baseUrl).href;
  } catch {
    // Se falhar, tentar concatenar simplesmente
    const base = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
    const path = url.startsWith('/') ? url : `/${url}`;
    return `${base}${path}`;
  }
}

/**
 * Faz download de uma imagem da URL
 * @param {string} imageUrl - URL da imagem
 * @returns {Promise<{buffer: Buffer, contentType: string, size: number}>} - Buffer da imagem e metadados
 */
export function downloadImage(imageUrl) {
  return new Promise((resolve, reject) => {
    console.log(`📥 Fazendo download da imagem: ${imageUrl}`);

    const protocol = imageUrl.startsWith('https') ? https : http;

    const request = protocol.get(imageUrl, (res) => {
      // Verificar status code
      if (res.statusCode !== 200) {
        return reject(new Error(`HTTP ${res.statusCode}: Não foi possível baixar a imagem`));
      }

      // Verificar Content-Type
      const contentType = res.headers['content-type'] || '';
      if (!ALLOWED_MIME_TYPES.some(type => contentType.includes(type))) {
        return reject(new Error(`Tipo de arquivo não permitido: ${contentType}`));
      }

      // Verificar Content-Length
      const contentLength = parseInt(res.headers['content-length'] || '0');
      if (contentLength > MAX_IMAGE_SIZE) {
        return reject(new Error(`Imagem muito grande: ${(contentLength / 1024 / 1024).toFixed(2)}MB`));
      }

      // Baixar imagem
      const chunks = [];
      let totalSize = 0;

      res.on('data', (chunk) => {
        chunks.push(chunk);
        totalSize += chunk.length;

        // Verificar tamanho durante o download
        if (totalSize > MAX_IMAGE_SIZE) {
          request.destroy();
          return reject(new Error(`Imagem muito grande: ${(totalSize / 1024 / 1024).toFixed(2)}MB`));
        }
      });

      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        console.log(`✅ Imagem baixada: ${(buffer.length / 1024).toFixed(2)}KB, tipo: ${contentType}`);
        resolve({
          buffer,
          contentType,
          size: buffer.length
        });
      });
    });

    request.on('error', (error) => {
      console.error('❌ Erro ao baixar imagem:', error.message);
      reject(error);
    });

    request.setTimeout(30000, () => {
      request.destroy();
      reject(new Error('Timeout ao baixar imagem (30s)'));
    });
  });
}

/**
 * Faz upload de uma imagem para o S3
 * @param {Buffer} buffer - Buffer da imagem
 * @param {string} contentType - Content-Type da imagem
 * @returns {Promise<string>} - URL pública da imagem no S3
 */
export async function uploadImageToS3(buffer, contentType) {
  try {
    if (!AWS_S3_BUCKET) {
      throw new Error('AWS_S3_BUCKET não configurado');
    }

    // Gerar nome único do arquivo
    const timestamp = Date.now();
    const random = Math.round(Math.random() * 1E9);
    const ext = getExtensionFromContentType(contentType);
    const key = `posts/auto-${timestamp}-${random}${ext}`;

    console.log(`📤 Fazendo upload para S3: ${key}`);

    // Upload para S3
    const command = new PutObjectCommand({
      Bucket: AWS_S3_BUCKET,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      // Não usar ACL - bucket deve ter política pública
    });

    await s3Client.send(command);

    // Construir URL pública
    const region = process.env.AWS_REGION || 'us-east-1';
    const url = `https://${AWS_S3_BUCKET}.s3.${region}.amazonaws.com/${key}`;

    console.log(`✅ Imagem enviada para S3: ${url}`);
    return url;
  } catch (error) {
    console.error('❌ Erro ao fazer upload para S3:', error.message);
    throw error;
  }
}

/**
 * Obtém extensão do arquivo baseado no Content-Type
 * @param {string} contentType - Content-Type
 * @returns {string} - Extensão do arquivo (ex: .jpg)
 */
function getExtensionFromContentType(contentType) {
  const mimeToExt = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
  };

  return mimeToExt[contentType] || '.jpg';
}

/**
 * Busca HTML de uma URL (com limite de redirects para evitar loops)
 * @param {string} url - URL para buscar
 * @param {number} maxRedirects - Número máximo de redirects (padrão: 3)
 * @param {number} redirectCount - Contador interno de redirects
 * @returns {Promise<string>} - HTML da página
 */
async function fetchHtml(url, maxRedirects = 3, redirectCount = 0) {
  // Detectar URLs de proteção anti-bot e parar imediatamente
  if (url.includes('queue-it.net') || url.includes('queueit')) {
    throw new Error('Bloqueado por proteção anti-bot (queue-it)');
  }

  // Limitar número de redirects
  if (redirectCount >= maxRedirects) {
    throw new Error(`Muitos redirects (máximo: ${maxRedirects})`);
  }

  console.log(`   🌐 [fetchHtml] Buscando HTML de: ${url} (redirect ${redirectCount}/${maxRedirects})`);
  
  return new Promise((resolve, reject) => {
    const protocol = url.startsWith('https') ? https : http;

    const request = protocol.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
      }
    }, (res) => {
      console.log(`   🌐 [fetchHtml] Status: ${res.statusCode}`);
      
      // Seguir redirects (301, 302, 307, 308) com limite
      if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location) {
        const redirectUrl = res.headers.location;
        console.log(`   🔄 [fetchHtml] Redirect para: ${redirectUrl}`);
        
        // Detectar queue-it no redirect e parar
        if (redirectUrl.includes('queue-it.net') || redirectUrl.includes('queueit')) {
          return reject(new Error('Bloqueado por proteção anti-bot (queue-it) no redirect'));
        }
        
        return fetchHtml(redirectUrl, maxRedirects, redirectCount + 1).then(resolve).catch(reject);
      }
      
      if (res.statusCode !== 200) {
        return reject(new Error(`HTTP ${res.statusCode}`));
      }

      let html = '';
      res.on('data', (chunk) => {
        html += chunk;
        // Limitar tamanho do HTML (máximo 1MB)
        if (html.length > 1024 * 1024) {
          request.destroy();
          return reject(new Error('HTML muito grande'));
        }
      });

      res.on('end', () => {
        console.log(`   🌐 [fetchHtml] HTML recebido (${html.length} chars)`);
        resolve(html);
      });
    });

    request.on('error', (err) => {
      console.error(`   ❌ [fetchHtml] Erro: ${err.message}`);
      reject(err);
    });
    
    // Timeout reduzido para 5 segundos (era 15s)
    request.setTimeout(5000, () => {
      request.destroy();
      console.error(`   ❌ [fetchHtml] Timeout após 5s`);
      reject(new Error('Timeout ao buscar HTML (5s)'));
    });
  });
}

/**
 * Busca conteúdo via Jina AI Reader (bypassa proteções anti-bot)
 * @param {string} url - URL para buscar
 * @returns {Promise<string>} - Conteúdo retornado pelo Jina
 */
async function fetchWithJina(url) {
  return new Promise((resolve, reject) => {
    const jinaUrl = `https://r.jina.ai/${url}`;
    console.log(`   🤖 [Jina] Buscando: ${url}`);

    const options = {
      headers: {
        'Accept': 'text/html',
        'X-Return-Format': 'html', // Pedir HTML para ter acesso às meta tags
      }
    };

    // Adicionar API key se disponível
    if (JINA_API_KEY) {
      options.headers['Authorization'] = `Bearer ${JINA_API_KEY}`;
    }

    const req = https.get(jinaUrl, options, (res) => {
      let data = '';

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        if (res.statusCode === 200) {
          console.log(`   ✅ [Jina] Conteúdo obtido (${data.length} chars)`);
          resolve(data);
        } else {
          reject(new Error(`Jina retornou status ${res.statusCode}`));
        }
      });
    });

    req.on('error', (err) => {
      reject(err);
    });

    // Timeout de 30 segundos
    req.setTimeout(30000, () => {
      req.destroy();
      reject(new Error('Jina timeout após 30s'));
    });
  });
}

/**
 * Lista de domínios conhecidos por terem proteção anti-bot (pular estratégia 1)
 */
const ANTI_BOT_DOMAINS = [
  'sympla.com.br',
  'sympla.com',
  'queue-it.net',
  'queueit.net'
];

/**
 * Verifica se uma URL tem proteção anti-bot conhecida
 */
function hasKnownAntiBot(url) {
  try {
    const urlObj = new URL(url);
    const hostname = urlObj.hostname.toLowerCase();
    return ANTI_BOT_DOMAINS.some(domain => hostname.includes(domain));
  } catch {
    return false;
  }
}

/**
 * Extrai imagem de uma fonte usando estratégia híbrida
 * @param {string} url - URL da fonte
 * @param {string} markdown - Conteúdo markdown do Jina (opcional)
 * @returns {Promise<string|null>} - URL da imagem encontrada ou null
 */
export async function extractImageFromSource(url, markdown = null) {
  try {
    console.log(`🖼️  Tentando extrair imagem de: ${url}`);

    // Verificar se é um domínio com proteção anti-bot conhecida
    const skipHttpDirect = hasKnownAntiBot(url);
    
    if (skipHttpDirect) {
      console.log('   ⚠️  Domínio com proteção anti-bot detectado - pulando HTTP direto');
    } else {
      // Estratégia 1: Tentar og:image via HTTP direto (apenas se não tiver anti-bot conhecido)
      try {
        console.log('   📋 [Estratégia 1] Tentando extrair og:image via HTTP direto...');
        const html = await fetchHtml(url);
        const ogImage = extractOgImage(html, url);
        
        if (ogImage) {
          console.log(`   ✅ og:image encontrado via HTTP: ${ogImage}`);
          return ogImage;
        }
        console.log('   ⚠️  og:image não encontrado via HTTP direto');
      } catch (error) {
        console.warn(`   ⚠️  HTTP direto falhou: ${error.message}`);
      }
    }

    // Estratégia 2: Usar Jina AI Reader para bypassar proteções anti-bot
    try {
      console.log('   📋 [Estratégia 2] Tentando via Jina AI Reader (bypassa anti-bot)...');
      const jinaContent = await fetchWithJina(url);
      
      // Tentar extrair og:image do conteúdo HTML retornado pelo Jina
      const ogImageFromJina = extractOgImage(jinaContent, url);
      if (ogImageFromJina) {
        console.log(`   ✅ og:image encontrado via Jina: ${ogImageFromJina}`);
        return ogImageFromJina;
      }
      
      // Tentar extrair imagem do markdown do Jina
      const markdownImageFromJina = extractImageFromMarkdown(jinaContent, url);
      if (markdownImageFromJina) {
        console.log(`   ✅ Imagem encontrada no markdown do Jina: ${markdownImageFromJina}`);
        return markdownImageFromJina;
      }
      
      console.log('   ⚠️  Nenhuma imagem encontrada via Jina');
    } catch (error) {
      console.warn(`   ⚠️  Jina AI Reader falhou: ${error.message}`);
    }

    // Estratégia 3: Tentar markdown fornecido (se existir)
    if (markdown) {
      try {
        console.log('   📋 [Estratégia 3] Tentando extrair imagem do markdown fornecido...');
        const markdownImage = extractImageFromMarkdown(markdown, url);
        
        if (markdownImage) {
          console.log(`   ✅ Imagem encontrada no markdown: ${markdownImage}`);
          return markdownImage;
        }
        console.log('   ⚠️  Nenhuma imagem encontrada no markdown');
      } catch (error) {
        console.warn(`   ⚠️  Erro ao processar markdown: ${error.message}`);
      }
    }

    console.log('   ❌ Nenhuma imagem encontrada em nenhuma estratégia');
    return null;
  } catch (error) {
    console.error(`❌ Erro ao extrair imagem de ${url}:`, error.message);
    return null;
  }
}

/**
 * Processa imagem completa: extrai, baixa e faz upload
 * @param {string} url - URL da fonte
 * @param {string} markdown - Conteúdo markdown do Jina (opcional)
 * @returns {Promise<string>} - URL da imagem no S3 ou URL do placeholder
 */
export async function processImageFromSource(url, markdown = null) {
  try {
    // Extrair URL da imagem
    const imageUrl = await extractImageFromSource(url, markdown);
    
    if (!imageUrl) {
      console.log('📷 Nenhuma imagem encontrada, usando placeholder');
      return getPlaceholderImageUrl();
    }

    // Download da imagem
    const { buffer, contentType } = await downloadImage(imageUrl);

    // Upload para S3
    const s3Url = await uploadImageToS3(buffer, contentType);

    return s3Url;
  } catch (error) {
    console.error('❌ Erro ao processar imagem:', error.message);
    console.log('📷 Usando placeholder devido ao erro');
    return getPlaceholderImageUrl();
  }
}

