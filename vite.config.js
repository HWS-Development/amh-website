import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { obtainCatalog } from './tools/fetch-public-catalog.mjs';
import { photoCreditText } from './tools/neighborhood-media.mjs';
import { neighborhoodCreditsPath } from './src/lib/neighborhoodPhoto.js';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { createLogger, defineConfig, loadEnv } from 'vite';
import inlineEditPlugin from './plugins/visual-editor/vite-plugin-react-inline-editor.js';
import editModeDevPlugin from './plugins/visual-editor/vite-plugin-edit-mode.js';
import iframeRouteRestorationPlugin from './plugins/vite-plugin-iframe-route-restoration.js';

const isDev = process.env.NODE_ENV !== 'production';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Vite dev-server middleware that serves the partner API routes locally,
 * mirroring the Vercel serverless function. Credentials stay server-side.
 *
 * All partner-API logic is inlined here to avoid dynamic-import issues on Windows.
 */
function partnerApiDevPlugin() {
  // ── token cache (lives for the lifetime of the dev server) ──
      let cachedToken = null;
      let tokenExpiresAt = 0;
      let cachedOrganizationId = null;
      let cachedLoginOrganizationFields = null;
      let cachedLoginPayloadPreview = null;

      const buildLoginPayloadPreview = (payload) => {
        if (!payload || typeof payload !== 'object') return null;

        return {
          tokenType: payload.tokenType ?? null,
          expiresIn: payload.expiresIn ?? null,
          accessTokenPresent: Boolean(payload.accessToken),
          app: payload.app ? {
            id: payload.app.id ?? null,
            name: payload.app.name ?? null,
            orgId: payload.app.orgId ?? payload.app.organizationId ?? null,
          } : null,
        };
      };

      const buildHotelDetailDebugInfo = (organizationId) => ({
        organizationId: organizationId || cachedOrganizationId || null,
        organizationSource: organizationId ? 'fallback' : (cachedOrganizationId ? 'login' : 'none'),
        loginOrganizationId: cachedOrganizationId || null,
        loginOrganizationFields: cachedLoginOrganizationFields,
        loginPayloadPreview: cachedLoginPayloadPreview,
      });

      const extractOrganizationIdFromLoginPayload = (payload) => payload?.organizationId
        || payload?.organization_id
        || payload?.orgId
        || payload?.org_id
        || payload?.app?.orgId
        || payload?.app?.organizationId
        || payload?.app?.org_id
        || payload?.app?.organization_id
        || payload?.organization?.id
        || payload?.org?.id
        || payload?.user?.organizationId
        || payload?.account?.organizationId
        || null;

      const getLoginOrganizationFields = (payload) => ({
        organization_id: payload?.organization_id ?? null,
        organizationId: payload?.organizationId ?? null,
        org_id: payload?.org_id ?? null,
        orgId: payload?.orgId ?? null,
        appOrgId: payload?.app?.orgId ?? null,
        appOrganizationId: payload?.app?.organizationId ?? null,
        appOrg_id: payload?.app?.org_id ?? null,
        appOrganization_id: payload?.app?.organization_id ?? null,
        organization: payload?.organization ?? null,
        org: payload?.org ?? null,
        userOrganizationId: payload?.user?.organizationId ?? null,
        accountOrganizationId: payload?.account?.organizationId ?? null,
      });

      const extractCentraHotelId = (imageUrls = []) => {
        const urls = Array.isArray(imageUrls) ? imageUrls : [];
        for (const url of urls) {
          const match = String(url).match(/\/(HT-[A-Z0-9]+)\//i);
          if (match) return match[1];
        }
        return null;
      };

      const extractCentraOrganizationId = (imageUrls = []) => {
        const urls = Array.isArray(imageUrls) ? imageUrls : [];
        for (const url of urls) {
          const match = String(url).match(/\/(ORG-[A-Z0-9]+)\//i);
          if (match) return match[1];
        }
        return null;
      };

      const buildPartnerUrl = (apiBaseUrl, endpointPath) => {
        const base = String(apiBaseUrl || '').replace(/\/$/, '');
        const endpoint = String(endpointPath || '');

        if (base.endsWith('/api') && endpoint.startsWith('/api/')) {
          return `${base}${endpoint.slice(4)}`;
        }

        return `${base}${endpoint}`;
      };

  return {
    name: 'partner-api-dev',
    configureServer(server) {
      // ── shared helpers ──
      const sendJson = (res, statusCode, body) => {
        const json = JSON.stringify(body);
        res.writeHead(statusCode, {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(json),
        });
        res.end(json);
      };

      const getEnv = () => {
        const env = loadEnv('development', process.cwd(), '');
        const apiBaseUrl = env.API_BASE_URL;
        const clientId = env.PARTNER_APP_CLIENT_ID;
        const clientSecret = env.PARTNER_APP_CLIENT_SECRET;

        if (!apiBaseUrl || !clientId || !clientSecret) {
          const missing = [
            !apiBaseUrl && 'API_BASE_URL',
            !clientId && 'PARTNER_APP_CLIENT_ID',
            !clientSecret && 'PARTNER_APP_CLIENT_SECRET',
          ].filter(Boolean);
          throw new Error(`Missing env vars: ${missing.join(', ')}. Check your .env file.`);
        }

        return { apiBaseUrl, clientId, clientSecret };
      };

      const appLogin = async (apiBaseUrl, clientId, clientSecret) => {
        const loginUrl = `${apiBaseUrl}/apps/login`;
        console.log(`[partner-api] POST ${loginUrl}`);

        const loginRes = await fetch(loginUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientId, clientSecret }),
        });

        const contentType = loginRes.headers.get('content-type') || '';
        const rawBody = await loginRes.text();

        console.log(`[partner-api] Login response: status=${loginRes.status}, content-type=${contentType}`);

        if (!loginRes.ok) {
          throw new Error(
            `Login failed — POST ${loginUrl} returned ${loginRes.status}.\n` +
            `  Content-Type: ${contentType}\n` +
            `  Body: ${rawBody.substring(0, 500)}`
          );
        }

        if (!contentType.includes('application/json')) {
          throw new Error(
            `Login failed — POST ${loginUrl} returned non-JSON response.\n` +
            `  Content-Type: ${contentType}\n` +
            `  Body (first 300 chars): ${rawBody.substring(0, 300)}`
          );
        }

        let loginBody;
        try {
          loginBody = JSON.parse(rawBody);
        } catch (parseErr) {
          throw new Error(
            `Login failed — could not parse JSON from POST ${loginUrl}.\n` +
            `  Parse error: ${parseErr.message}\n` +
            `  Body (first 300 chars): ${rawBody.substring(0, 300)}`
          );
        }

        const payload = loginBody.data ?? loginBody;
        console.log(`[partner-api] Login payload: ${JSON.stringify(buildLoginPayloadPreview(payload))}`);
        const loginOrganizationFields = getLoginOrganizationFields(payload);
        if (!payload.accessToken) {
          throw new Error(
            `Login succeeded (${loginRes.status}) but no accessToken in response.\n` +
            `  Response keys: ${JSON.stringify(Object.keys(loginBody))}\n` +
            `  Payload keys: ${JSON.stringify(Object.keys(payload))}\n` +
            `  Full response: ${rawBody.substring(0, 500)}`
          );
        }

        cachedToken = payload.accessToken;
        cachedOrganizationId = extractOrganizationIdFromLoginPayload(payload);
        cachedLoginOrganizationFields = loginOrganizationFields;
        cachedLoginPayloadPreview = buildLoginPayloadPreview(payload);
        tokenExpiresAt = Date.now() + ((payload.expiresIn || 3600) - 60) * 1000;
        console.log(`[partner-api] Login organization fields: ${JSON.stringify(loginOrganizationFields)}`);
        console.log(`[partner-api] Login OK — token cached, expires in ${payload.expiresIn || 3600}s, organizationId=${cachedOrganizationId || 'none'}`);
        return cachedToken;
      };

      const getValidToken = async (apiBaseUrl, clientId, clientSecret) => {
        if (cachedToken && Date.now() < tokenExpiresAt) return cachedToken;
        return appLogin(apiBaseUrl, clientId, clientSecret);
      };

      /**
       * Fetch from the partner API with token management and 401 retry.
       */
      const partnerFetch = async (apiBaseUrl, clientId, clientSecret, endpointPath, organizationId) => {
        let token = await getValidToken(apiBaseUrl, clientId, clientSecret);
        let resolvedOrganizationId = organizationId || cachedOrganizationId;
        const debugInfo = buildHotelDetailDebugInfo(organizationId);

        const url = buildPartnerUrl(apiBaseUrl, endpointPath);
        console.log(`[partner-api] GET ${url}`);
        if (/\/partner\/hotels\/[^/]+\/content$/i.test(endpointPath)) {
          console.log(`[partner-api] Final x-organization-id: ${resolvedOrganizationId || 'none'} (source: ${debugInfo.organizationSource})`);
        }

        let apiRes = await fetch(url, {
          headers: {
            Authorization: `Bearer ${token}`,
            ...(resolvedOrganizationId ? { 'x-organization-id': resolvedOrganizationId } : {}),
          },
        });

        console.log(`[partner-api] Response: status=${apiRes.status}`);

        // retry once on 401
        if (apiRes.status === 401) {
          console.log('[partner-api] Got 401 — refreshing token and retrying...');
          cachedToken = null;
          cachedLoginPayloadPreview = null;
          cachedLoginOrganizationFields = null;
          token = await appLogin(apiBaseUrl, clientId, clientSecret);
          resolvedOrganizationId = organizationId || cachedOrganizationId;
          const retryDebugInfo = buildHotelDetailDebugInfo(organizationId);
          if (/\/partner\/hotels\/[^/]+\/content$/i.test(endpointPath)) {
            console.log(`[partner-api] Final retry x-organization-id: ${resolvedOrganizationId || 'none'} (source: ${retryDebugInfo.organizationSource})`);
          }
          apiRes = await fetch(url, {
            headers: {
              Authorization: `Bearer ${token}`,
              ...(resolvedOrganizationId ? { 'x-organization-id': resolvedOrganizationId } : {}),
            },
          });
          console.log(`[partner-api] Retry response: status=${apiRes.status}`);
        }

        const resContentType = apiRes.headers.get('content-type') || '';
        const rawBody = await apiRes.text();

        if (!apiRes.ok) {
          throw new Error(
            `Partner API fetch failed — GET ${url} returned ${apiRes.status}.\n` +
            `  Content-Type: ${resContentType}\n` +
            `  Body: ${rawBody.substring(0, 500)}`
          );
        }

        if (!resContentType.includes('application/json')) {
          throw new Error(
            `Partner API fetch — GET ${url} returned non-JSON response.\n` +
            `  Content-Type: ${resContentType}\n` +
            `  Body (first 300 chars): ${rawBody.substring(0, 300)}`
          );
        }

        let body;
        try {
          body = JSON.parse(rawBody);
        } catch (parseErr) {
          throw new Error(
            `Partner API fetch — could not parse JSON from GET ${url}.\n` +
            `  Parse error: ${parseErr.message}\n` +
            `  Body (first 300 chars): ${rawBody.substring(0, 300)}`
          );
        }

        if (!body.success) {
          throw new Error(
            `Partner API fetch — API returned success=false.\n` +
            `  Message: ${body.message || 'none'}\n` +
            `  Code: ${body.code || 'none'}\n` +
            `  Full response: ${rawBody.substring(0, 500)}`
          );
        }

        return body.data;
      };

      // ── Route: GET /api/partner/catalogs ──
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url || '', 'http://localhost');
        if (url.pathname !== '/api/partner/catalogs') return next();
        if (req.method !== 'GET') {
          sendJson(res, 405, { success: false, error: 'Method not allowed' });
          return;
        }

        try {
          const { apiBaseUrl, clientId, clientSecret } = getEnv();
          const endpoints = {
            amenities: '/hotel-content/catalogs/amenities',
            services: '/hotel-content/catalogs/services',
            bookingConditions: '/hotel-content/catalogs/booking-conditions',
            neighborhoods: '/hotel-content/catalogs/neighborhoods',
          };
          const data = {};

          for (const [key, endpoint] of Object.entries(endpoints)) {
            data[key] = await partnerFetch(apiBaseUrl, clientId, clientSecret, endpoint);
          }

          sendJson(res, 200, { success: true, data });
        } catch (err) {
          console.error(`[partner-api] ERROR (catalogs):\n${err.message}`);
          sendJson(res, 500, { success: false, error: err.message });
        }
      });

      // ── Route: GET /api/partner/hotels[?id=:id] ──
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url || '', 'http://localhost');
        if (url.pathname !== '/api/partner/hotels') return next();
        if (req.method !== 'GET') {
          sendJson(res, 405, { success: false, error: 'Method not allowed' });
          return;
        }

        try {
          const { apiBaseUrl, clientId, clientSecret } = getEnv();
          const hotelId = url.searchParams.get('id');
          const data = await partnerFetch(
            apiBaseUrl,
            clientId,
            clientSecret,
            hotelId ? `/api/partner/hotels/${hotelId}/content` : '/partner/hotels/content?limit=all'
          );

          if (hotelId) {
            console.log(`[partner-api] Success — returning hotel ${hotelId}`);
            sendJson(res, 200, { success: true, data });
            return;
          }

          const count = Array.isArray(data) ? data.length : 'N/A';
          console.log(`[partner-api] Success — returning ${count} hotels`);
          sendJson(res, 200, { success: true, data });
        } catch (err) {
          console.error(`[partner-api] ERROR:\n${err.message}`);
          sendJson(res, 500, { success: false, error: err.message });
        }
      });

      // ── Route: GET /api/partner/hotels/:id/content ──
      server.middlewares.use(async (req, res, next) => {
        const match = req.url?.match(/^\/api\/partner\/hotels\/([^/?]+)\/content(?:\?.*)?$/);
        if (!match) return next();
        if (req.method !== 'GET') {
          sendJson(res, 405, { success: false, error: 'Method not allowed' });
          return;
        }

        const hotelId = decodeURIComponent(match[1]);

        try {
          const { apiBaseUrl, clientId, clientSecret } = getEnv();
          const endpoint = `/api/partner/hotels/${hotelId}/content`;
          const requestOrganizationId = req.headers['x-partner-organization-id'];
          let data;
          let debug;
          let upstreamHotelId = hotelId;
          let fallbackAttempted = false;
          try {
            console.log(`[partner-api] Attempting detail fetch with organization source: ${requestOrganizationId ? 'request' : (cachedOrganizationId ? 'login' : 'none')}`);
            data = await partnerFetch(apiBaseUrl, clientId, clientSecret, endpoint, requestOrganizationId);
            debug = {
              hotelId,
              upstreamHotelId,
              fallbackAttempted,
            };
          } catch (err) {
            fallbackAttempted = true;
            console.log(`[partner-api] Initial detail fetch failed, attempting organization fallback for ${hotelId}: ${err.message}`);
            const hotels = await partnerFetch(apiBaseUrl, clientId, clientSecret, '/partner/hotels/content?limit=all');
            const matchedHotel = Array.isArray(hotels)
              ? hotels.find((item) =>
                  String(item.id) === String(hotelId) || extractCentraHotelId(item.image_urls) === hotelId
                )
              : null;
            if (!matchedHotel) {
              throw new Error(`Hotel ${hotelId} not found in listing fallback`);
            }
            const organizationId = matchedHotel ? extractCentraOrganizationId(matchedHotel.image_urls) : undefined;
            const centraHotelId = extractCentraHotelId(matchedHotel.image_urls);
            console.log(`[partner-api] Matched hotel from list: ${matchedHotel ? JSON.stringify({
              id: matchedHotel.id,
              centraHotelId,
              organizationId,
              firstImageUrl: matchedHotel.image_urls?.[0] || null,
            }) : 'not found'}`);
            if (centraHotelId) {
              try {
                upstreamHotelId = centraHotelId;
                console.log(`[partner-api] Retrying detail with Centra hotel ID ${centraHotelId}`);
                data = await partnerFetch(
                  apiBaseUrl,
                  clientId,
                  clientSecret,
                  `/api/partner/hotels/${centraHotelId}/content`,
                  organizationId
                );
              } catch (retryErr) {
                console.log(`[partner-api] Centra hotel ID retry failed, returning listing data: ${retryErr.message}`);
                data = matchedHotel;
              }
            } else {
              data = matchedHotel;
            }
            debug = {
              hotelId,
              upstreamHotelId,
              fallbackAttempted,
            };
          }
          console.log(`[partner-api] Upstream endpoint called: ${apiBaseUrl}${endpoint}`);
          console.log(`[partner-api] Success — returning hotel ${hotelId}`);
          sendJson(res, 200, { success: true, data, debug });
        } catch (err) {
          console.error(`[partner-api] ERROR (hotel ${hotelId}):\n${err.message}`);
          sendJson(res, 500, {
            success: false,
            error: err.message,
            debug: {
              hotelId,
            },
          });
        }
      });
    },
  };
}

const configHorizonsViteErrorHandler = `
const observer = new MutationObserver((mutations) => {
	for (const mutation of mutations) {
		for (const addedNode of mutation.addedNodes) {
			if (
				addedNode.nodeType === Node.ELEMENT_NODE &&
				(
					addedNode.tagName?.toLowerCase() === 'vite-error-overlay' ||
					addedNode.classList?.contains('backdrop')
				)
			) {
				handleViteOverlay(addedNode);
			}
		}
	}
});

observer.observe(document.documentElement, {
	childList: true,
	subtree: true
});

function handleViteOverlay(node) {
	if (!node.shadowRoot) {
		return;
	}

	const backdrop = node.shadowRoot.querySelector('.backdrop');

	if (backdrop) {
		const overlayHtml = backdrop.outerHTML;
		const parser = new DOMParser();
		const doc = parser.parseFromString(overlayHtml, 'text/html');
		const messageBodyElement = doc.querySelector('.message-body');
		const fileElement = doc.querySelector('.file');
		const messageText = messageBodyElement ? messageBodyElement.textContent.trim() : '';
		const fileText = fileElement ? fileElement.textContent.trim() : '';
		const error = messageText + (fileText ? ' File:' + fileText : '');

		window.parent.postMessage({
			type: 'horizons-vite-error',
			error,
		}, '*');
	}
}
`;

const configHorizonsRuntimeErrorHandler = `
window.onerror = (message, source, lineno, colno, errorObj) => {
	const errorDetails = errorObj ? JSON.stringify({
		name: errorObj.name,
		message: errorObj.message,
		stack: errorObj.stack,
		source,
		lineno,
		colno,
	}) : null;

	window.parent.postMessage({
		type: 'horizons-runtime-error',
		message,
		error: errorDetails
	}, '*');
};
`;

const configHorizonsConsoleErrroHandler = `
const originalConsoleError = console.error;
console.error = function(...args) {
	originalConsoleError.apply(console, args);

	let errorString = '';

	for (let i = 0; i < args.length; i++) {
		const arg = args[i];
		if (arg instanceof Error) {
			errorString = arg.stack || \`\${arg.name}: \${arg.message}\`;
			break;
		}
	}

	if (!errorString) {
		errorString = args.map(arg => typeof arg === 'object' ? JSON.stringify(arg) : String(arg)).join(' ');
	}

	window.parent.postMessage({
		type: 'horizons-console-error',
		error: errorString
	}, '*');
};
`;

const configWindowFetchMonkeyPatch = `
const originalFetch = window.fetch;

window.fetch = function(...args) {
	const url = args[0] instanceof Request ? args[0].url : args[0];

	// Skip WebSocket URLs
	if (url.startsWith('ws:') || url.startsWith('wss:')) {
		return originalFetch.apply(this, args);
	}

	return originalFetch.apply(this, args)
		.then(async response => {
			const contentType = response.headers.get('Content-Type') || '';
			const isOpaqueResponse = response.type === 'opaque' || response.status === 0;

			// Exclude HTML document responses
			const isDocumentResponse =
				contentType.includes('text/html') ||
				contentType.includes('application/xhtml+xml');

			if (!response.ok && !isDocumentResponse && !isOpaqueResponse) {
					const responseClone = response.clone();
					const errorFromRes = await responseClone.text();
					const requestUrl = response.url;
					console.error(\`Fetch error from \${requestUrl}: \${errorFromRes}\`);
			}

			return response;
		})
		.catch(error => {
			if (!url.match(/\.html?$/i)) {
				console.error(error);
			}

			throw error;
		});
};
`;

const addTransformIndexHtml = {
	name: 'add-transform-index-html',
	transformIndexHtml(html) {
		const tags = [
			{
				tag: 'script',
				attrs: { type: 'module' },
				children: configHorizonsRuntimeErrorHandler,
				injectTo: 'head',
			},
			{
				tag: 'script',
				attrs: { type: 'module' },
				children: configHorizonsViteErrorHandler,
				injectTo: 'head',
			},
			{
				tag: 'script',
				attrs: {type: 'module'},
				children: configHorizonsConsoleErrroHandler,
				injectTo: 'head',
			},
			{
				tag: 'script',
				attrs: { type: 'module' },
				children: configWindowFetchMonkeyPatch,
				injectTo: 'head',
			},
		];

		if (!isDev && process.env.TEMPLATE_BANNER_SCRIPT_URL && process.env.TEMPLATE_REDIRECT_URL) {
			tags.push(
				{
					tag: 'script',
					attrs: {
						src: process.env.TEMPLATE_BANNER_SCRIPT_URL,
						'template-redirect-url': process.env.TEMPLATE_REDIRECT_URL,
					},
					injectTo: 'head',
				}
			);
		}

		return {
			html,
			tags,
		};
	},
};

const devCatalog = {
	name: 'amh-dev-catalog',
	configureServer(server) {
		let loading;
		const photos = () => loading ||= Promise.all([obtainCatalog(), import('./tools/catalog-photos.mjs'), readFile(path.join(__dirname, 'src/lib/mgh-catalog.local.json'), 'utf8')])
			.then(([data, { prepareCatalogPhotos }, snapshot]) => prepareCatalogPhotos(data, { scope: process.env.AMH_CATALOG_PHOTO_SCOPE || 'all', editorial: JSON.parse(snapshot) }))
			.catch((error) => { loading = null; throw error; });
		server.middlewares.use('/__amh-catalog.json', async (_req, res) => {
			try {
				const { source } = await photos();
				res.setHeader('Content-Type', 'application/json; charset=utf-8');
				res.end(JSON.stringify(source));
			} catch (error) { res.statusCode = 503; res.end(error.message); }
		});
		server.middlewares.use(neighborhoodCreditsPath, async (_req, res) => {
			try {
				const { photoCredits } = await photos();
				res.setHeader('Content-Type', 'text/plain; charset=utf-8');
				res.end(photoCreditText(photoCredits));
			} catch (error) { res.statusCode = 503; res.end(error.message); }
		});
		server.middlewares.use('/media/riads', async (req, res, next) => {
			const filename = /^\/([a-f0-9]{20}-(?:[1-9]\d{0,3}x[1-9]\d{0,3}|480|768)\.webp)$/.exec(new URL(req.url, 'http://localhost').pathname)?.[1];
			if (!filename) return next();
			try {
				const { assetDir } = await photos();
				const image = await readFile(path.join(assetDir, filename));
				res.setHeader('Content-Type', 'image/webp');
				res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
				res.end(req.method === 'HEAD' ? undefined : image);
			} catch { res.statusCode = 404; res.end(); }
		});
	},
};

const logger = createLogger()
const loggerError = logger.error

logger.error = (msg, options) => {
	if (options?.error?.toString().includes('CssSyntaxError: [postcss]')) {
		return;
	}

	loggerError(msg, options);
}

export default defineConfig(({ isSsrBuild }) => ({
	customLogger: logger,
	plugins: [
		...(isDev ? [inlineEditPlugin(), editModeDevPlugin(), iframeRouteRestorationPlugin(), partnerApiDevPlugin(), devCatalog] : []),
		react(),
		...(isDev ? [addTransformIndexHtml] : [])
	],
	server: {
		cors: true,
		headers: {
			'Cross-Origin-Embedder-Policy': 'credentialless',
		},
		allowedHosts: true,
	},
	resolve: {
		extensions: ['.jsx', '.js', '.tsx', '.ts', '.json', ],
		alias: {
			'@': path.resolve(__dirname, './src'),
		},
	},
	build: {
		outDir: process.env.AMH_DIST || 'dist',
		manifest: !isSsrBuild,
		cssCodeSplit: false,
		rollupOptions: {
			...(!isSsrBuild ? { input: { index: path.resolve(__dirname, 'index.html'), privacy: path.resolve(__dirname, 'src/consent-entry.js') } } : {}),
			external: [
				'@babel/parser',
				'@babel/traverse',
				'@babel/generator',
				'@babel/types'
			]
		}
	},
	ssr: { noExternal: ['gsap', 'react-icons', 'react-helmet', 'use-query-params', 'serialize-query-params'] },
}));
