Phase 8 replay-only consolidated source overlay.
1. Stop npm run dev (Ctrl+C). Back up frontend-premium.
2. Extract this ZIP into frontend-premium (not src), replace all files. Keep package.json, node_modules, next.config and .env.local.
3. Remove RAPIDAPI_* and CRICKET_API_KEY entries from .env.local; keep existing Groq/Gemini settings. Rotate exposed keys.
4. Run npx tsc --noEmit then npm run dev. Open http://localhost:3000.
Explore Matches contains six fictional scenarios across T20, ODI, Test and T10. Live Match Centre is a simulated replay, not a real feed. Test is a fourth-innings session example; non-IPL player names may be placeholders. Existing tactical, tutor and player AI features remain and may use their own API quotas. Video analysis is not added by this patch.
No live sports API requests remain in this source overlay. Full Next build not tested because project dependencies are not bundled.
