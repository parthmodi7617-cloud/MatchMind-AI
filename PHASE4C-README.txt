Extract into frontend-premium. Replace TacticalVision.tsx. Create or edit .env.local (do not overwrite existing keys):
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-2.5-flash
Restart npm run dev. Open AI Tactical Vision, click Next Ball, then Generate AI analysis. Auto analysis is optional and pauses during playback. API requests may incur costs. Keep key private. Before public deployment add authentication and rate limiting to /api/tactics.
