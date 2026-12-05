import type { Metadata } from 'next';
import './globals.css';
import './polish.css';
import './universe.css';
import './mobile.css';

export const metadata: Metadata = {
  title: 'MatchMind AI | Beyond the Scoreboard',
  description: 'Understand cricket as it happens.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  );
}
