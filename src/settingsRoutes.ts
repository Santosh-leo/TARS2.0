import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

dotenv.config();

const router = express.Router();

// ─── In-Memory Connection Status ────────────────────────────────────────────
interface ConnectionStatus {
    connected: boolean;
    lastTested: string | null;
    message: string;
    userInfo?: string;
}

let jiraStatus: ConnectionStatus = {
    connected: false,
    lastTested: null,
    message: 'Not tested yet'
};

let groqStatus: ConnectionStatus = {
    connected: false,
    lastTested: null,
    message: 'Not tested yet'
};

// ─── Helper: Update .env File ───────────────────────────────────────────────
function updateEnvFile(updates: Record<string, string>): void {
    const envPath = path.resolve(__dirname, '..', '.env');
    let envContent = '';

    if (fs.existsSync(envPath)) {
        envContent = fs.readFileSync(envPath, 'utf-8');
    }

    for (const [key, value] of Object.entries(updates)) {
        // Match the key at the start of a line (with optional spaces around =)
        const regex = new RegExp(`^${key}\\s*=.*$`, 'm');
        if (regex.test(envContent)) {
            envContent = envContent.replace(regex, `${key}=${value}`);
        } else {
            envContent = envContent.trimEnd() + `\n${key}=${value}\n`;
        }
    }

    fs.writeFileSync(envPath, envContent, 'utf-8');

    // Reload env vars into process.env
    dotenv.config({ override: true });
}

// ─── Jira: Test Connection ──────────────────────────────────────────────────
// POST /api/settings/jira/test-connection
router.post('/jira/test-connection', async (req: Request, res: Response) => {
    try {
        const { baseUrl, email, token } = req.body;

        if (!baseUrl || !email || !token) {
            res.status(400).json({
                success: false,
                error: 'All fields are required: baseUrl, email, and token.'
            });
            return;
        }

        // Normalize the base URL (strip trailing /jira or slashes)
        let apiBase: string;
        try {
            const url = new URL(baseUrl);
            apiBase = `${url.protocol}//${url.host}`;
        } catch {
            apiBase = baseUrl.replace(/\/jira\/?$/, '').replace(/\/$/, '');
        }

        const authHeader = 'Basic ' + Buffer.from(`${email}:${token}`).toString('base64');

        console.log(`[Settings] Testing Jira connection to: ${apiBase}/rest/api/3/myself`);

        // Use AbortController for timeout
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);

        const response = await fetch(`${apiBase}/rest/api/3/myself`, {
            method: 'GET',
            headers: {
                'Authorization': authHeader,
                'Accept': 'application/json',
                'Content-Type': 'application/json'
            },
            signal: controller.signal
        });

        clearTimeout(timeout);

        if (response.ok) {
            const userData = await response.json();
            const displayName = userData.displayName || userData.emailAddress || 'Unknown User';

            jiraStatus = {
                connected: true,
                lastTested: new Date().toISOString(),
                message: `Connected as ${displayName}`,
                userInfo: displayName
            };

            console.log(`[Settings] Jira connection successful: ${displayName}`);

            res.json({
                success: true,
                message: `Connection successful! Authenticated as ${displayName}.`,
                userInfo: displayName,
                lastTested: jiraStatus.lastTested
            });
        } else if (response.status === 401 || response.status === 403) {
            const errorText = await response.text().catch(() => response.statusText);
            jiraStatus = {
                connected: false,
                lastTested: new Date().toISOString(),
                message: 'Invalid credentials'
            };

            console.error(`[Settings] Jira auth failed: ${response.status}`);
            res.status(401).json({
                success: false,
                error: 'Authentication failed. Please check your email and API token.',
                details: errorText
            });
        } else if (response.status === 429) {
            jiraStatus = {
                connected: false,
                lastTested: new Date().toISOString(),
                message: 'Rate limited'
            };
            res.status(429).json({
                success: false,
                error: 'Rate limited by Jira. Please wait a moment and try again.'
            });
        } else {
            const errorText = await response.text().catch(() => response.statusText);
            jiraStatus = {
                connected: false,
                lastTested: new Date().toISOString(),
                message: `Error ${response.status}`
            };
            res.status(response.status).json({
                success: false,
                error: `Jira API returned ${response.status}: ${errorText}`
            });
        }
    } catch (error: any) {
        const isTimeout = error.name === 'AbortError';
        jiraStatus = {
            connected: false,
            lastTested: new Date().toISOString(),
            message: isTimeout ? 'Connection timed out' : 'Network error'
        };

        console.error('[Settings] Jira connection error:', error.message);
        res.status(500).json({
            success: false,
            error: isTimeout
                ? 'Connection timed out. Please check the Jira URL and try again.'
                : `Network error: ${error.message}`
        });
    }
});

// ─── Jira: Save Credentials ────────────────────────────────────────────────
// POST /api/settings/jira/save
router.post('/jira/save', async (req: Request, res: Response) => {
    try {
        const { baseUrl, email, token } = req.body;

        if (!baseUrl || !email || !token) {
            res.status(400).json({ success: false, error: 'All fields are required.' });
            return;
        }

        updateEnvFile({
            'JIRA_BASE_URL': baseUrl,
            'JIRA_EMAIL': email,
            'JIRA_TOKEN': token
        });

        // Also update process.env immediately
        process.env.JIRA_BASE_URL = baseUrl;
        process.env.JIRA_EMAIL = email;
        process.env.JIRA_TOKEN = token;

        console.log('[Settings] Jira credentials saved to .env');

        res.json({
            success: true,
            message: 'Jira credentials saved successfully.'
        });
    } catch (error: any) {
        console.error('[Settings] Failed to save Jira credentials:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to save credentials: ' + error.message
        });
    }
});

// ─── Groq: Test Connection ──────────────────────────────────────────────────
// POST /api/settings/groq/test-connection
router.post('/groq/test-connection', async (req: Request, res: Response) => {
    try {
        const { apiKey } = req.body;

        if (!apiKey) {
            res.status(400).json({
                success: false,
                error: 'API Key is required.'
            });
            return;
        }

        console.log('[Settings] Testing Groq LLM connection...');

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20000);

        const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: 'llama-3.3-70b-versatile',
                messages: [
                    {
                        role: 'user',
                        content: "Say 'connection successful' in one word."
                    }
                ],
                temperature: 0.1,
                max_tokens: 20
            }),
            signal: controller.signal
        });

        clearTimeout(timeout);

        if (response.ok) {
            const data = await response.json();
            const llmResponse = data.choices?.[0]?.message?.content?.trim() || 'OK';
            const modelUsed = data.model || 'llama-3.3-70b-versatile';

            groqStatus = {
                connected: true,
                lastTested: new Date().toISOString(),
                message: `Connected – Model: ${modelUsed}`,
                userInfo: modelUsed
            };

            console.log(`[Settings] Groq connection successful. Response: "${llmResponse}"`);

            res.json({
                success: true,
                message: `Connection successful! Model responded: "${llmResponse}"`,
                model: modelUsed,
                llmResponse,
                lastTested: groqStatus.lastTested
            });
        } else if (response.status === 401) {
            groqStatus = {
                connected: false,
                lastTested: new Date().toISOString(),
                message: 'Invalid API key'
            };
            res.status(401).json({
                success: false,
                error: 'Invalid API key. Please check your Groq API key and try again.'
            });
        } else if (response.status === 429) {
            const errorData = await response.json().catch(() => ({}));
            groqStatus = {
                connected: false,
                lastTested: new Date().toISOString(),
                message: 'Rate limited'
            };
            res.status(429).json({
                success: false,
                error: 'Rate limited by Groq. Please wait a moment and try again.',
                details: errorData.error?.message || ''
            });
        } else {
            const errorText = await response.text().catch(() => response.statusText);
            groqStatus = {
                connected: false,
                lastTested: new Date().toISOString(),
                message: `Error ${response.status}`
            };
            res.status(response.status).json({
                success: false,
                error: `Groq API returned ${response.status}: ${errorText}`
            });
        }
    } catch (error: any) {
        const isTimeout = error.name === 'AbortError';
        groqStatus = {
            connected: false,
            lastTested: new Date().toISOString(),
            message: isTimeout ? 'Connection timed out' : 'Network error'
        };

        console.error('[Settings] Groq connection error:', error.message);
        res.status(500).json({
            success: false,
            error: isTimeout
                ? 'Connection timed out. The Groq API may be slow or unavailable.'
                : `Network error: ${error.message}`
        });
    }
});

// ─── Groq: Save API Key ────────────────────────────────────────────────────
// POST /api/settings/groq/save
router.post('/groq/save', async (req: Request, res: Response) => {
    try {
        const { apiKey } = req.body;

        if (!apiKey) {
            res.status(400).json({ success: false, error: 'API Key is required.' });
            return;
        }

        updateEnvFile({ 'GROQ_API_KEY': apiKey });
        process.env.GROQ_API_KEY = apiKey;

        console.log('[Settings] Groq API key saved to .env');

        res.json({
            success: true,
            message: 'Groq API key saved successfully.'
        });
    } catch (error: any) {
        console.error('[Settings] Failed to save Groq API key:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to save API key: ' + error.message
        });
    }
});

// ─── Playwright: Save Configuration ─────────────────────────────────────────
// POST /api/settings/playwright/save
router.post('/playwright/save', async (req: Request, res: Response) => {
    try {
        const { baseUrl, headless } = req.body;

        const updates: Record<string, string> = {};
        if (baseUrl !== undefined) {
            updates['PLAYWRIGHT_BASE_URL'] = baseUrl;
            process.env.PLAYWRIGHT_BASE_URL = baseUrl;
        }
        if (headless !== undefined) {
            updates['PLAYWRIGHT_HEADLESS'] = String(headless);
            process.env.PLAYWRIGHT_HEADLESS = String(headless);
        }

        if (Object.keys(updates).length > 0) {
            updateEnvFile(updates);
        }

        console.log('[Settings] Playwright configuration saved');

        res.json({
            success: true,
            message: 'Playwright configuration saved successfully.',
            config: {
                baseUrl: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000',
                headless: process.env.PLAYWRIGHT_HEADLESS === 'true',
                environment: process.env.NODE_ENV || 'development'
            }
        });
    } catch (error: any) {
        console.error('[Settings] Failed to save Playwright config:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to save configuration: ' + error.message
        });
    }
});

// ─── Get All Connection Statuses ────────────────────────────────────────────
// GET /api/settings/status
router.get('/status', (_req: Request, res: Response) => {
    res.json({
        jira: {
            ...jiraStatus,
            hasCredentials: !!(process.env.JIRA_BASE_URL && process.env.JIRA_EMAIL && process.env.JIRA_TOKEN)
        },
        groq: {
            ...groqStatus,
            hasCredentials: !!process.env.GROQ_API_KEY
        },
        playwright: {
            baseUrl: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000',
            headless: process.env.PLAYWRIGHT_HEADLESS === 'true',
            environment: process.env.NODE_ENV || 'development'
        }
    });
});

// ─── Get Saved Credentials (masked) ─────────────────────────────────────────
// GET /api/settings/credentials
router.get('/credentials', (_req: Request, res: Response) => {
    const maskToken = (token: string | undefined): string => {
        if (!token) return '';
        if (token.length <= 8) return '••••••••';
        return token.substring(0, 4) + '••••' + token.substring(token.length - 4);
    };

    res.json({
        jira: {
            baseUrl: process.env.JIRA_BASE_URL || '',
            email: process.env.JIRA_EMAIL || '',
            token: maskToken(process.env.JIRA_TOKEN),
            hasToken: !!process.env.JIRA_TOKEN
        },
        groq: {
            apiKey: maskToken(process.env.GROQ_API_KEY),
            hasKey: !!process.env.GROQ_API_KEY
        },
        playwright: {
            baseUrl: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000',
            headless: process.env.PLAYWRIGHT_HEADLESS === 'true'
        }
    });
});

export default router;
