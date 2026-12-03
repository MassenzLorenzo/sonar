// Elenca i modelli disponibili sul gateway (usa LLM_BASE_URL e LLM_API_KEY dal file .env).
import 'dotenv/config';
import Anthropic from '@anthropic-ai/sdk';

if (!process.env.LLM_BASE_URL || !process.env.LLM_API_KEY) {
  console.error('Compila LLM_BASE_URL e LLM_API_KEY nel file .env.');
  process.exit(1);
}
const client = new Anthropic({ apiKey: process.env.LLM_API_KEY, baseURL: process.env.LLM_BASE_URL.replace(/\/$/, '') });
try {
  for await (const m of client.models.list()) console.log(m.id);
} catch (err) {
  console.error(`Il gateway non ha restituito l'elenco (${err.status ?? err.message}). Controlla i modelli sul sito dell'evento.`);
  process.exit(1);
}
