import type { AppTemplate } from '../types';

export const APP_TEMPLATES: AppTemplate[] = [
  {
    id: 'social-app',
    title: 'Social App',
    category: 'Community',
    summary: 'Real social network with unique usernames, Search, Online Now, Live Now, WebRTC Go Live, co-hosting, notifications, and sharing.',
    accent: '#A78BFA',
    previewKind: 'social',
    prompt:
      'Build a mobile-first real Social Live App wired to window.RAMBU_SOCIAL, window.RAMBU_WEBRTC, window.RAMBU_SHARE, and window.RAMBU_FIREBASE. Include tabs for Feed, Search, Live, Create, and Profile. Features: real profile setup with display name, unique @username, photo URL, bio, real Search people by name or username with Follow/Unfollow, Online Now green-dot list from Firestore heartbeat, Live Now list with host photo, username, viewer count, Go Live with WebRTC camera/mic + live comments + hearts + side-by-side co-host invite, in-app notifications when followed creators go live, guest watching without login, exact safety text "RAMBU will never ask for OTP, PIN, or password to watch live.", and share buttons for WhatsApp, Facebook, TikTok, YouTube, and Copy Link. Zero fake people, zero fake online users, zero fake lives, zero alerts.',
  },
  {
    id: 'wallet-app',
    title: 'Wallet App',
    category: 'Finance',
    summary: 'Balance card, instant send & receive flows, savings goals, virtual card freeze toggle, and transaction ledger.',
    accent: '#FACC15',
    previewKind: 'wallet',
    prompt:
      'Build a mobile-first modern Wallet App called VaultPay with a crisp matte black, deep purple, and electric yellow design. Include tabs for Home, Cards, Send, Goals, and History. Features: total balance card with hide/show toggle, quick actions for Send, Request, and Top Up, interactive virtual debit card with reveal CVV and Freeze Card toggle, Send Money form that validates balance and records real transactions into the ledger, Savings Goals with progress bars and add-funds modal, and filterable Transaction History (All, Incoming, Outgoing) with search. Persist all balances and transactions in localStorage wrapped in try/catch. No alerts, use inline toast feedback.',
  },
  {
    id: 'shop-app',
    title: 'Shop',
    category: 'Commerce',
    summary: 'Curated storefront with category filters, product quick-view modal, size selector, cart drawer, and checkout.',
    accent: '#F59E0B',
    previewKind: 'shop',
    prompt:
      'Build a mobile-first modern Shop storefront called Atelier Drop for minimalist streetwear and tech accessories. Include category filter tabs (All, Apparel, Carry, Audio, Objects), live search bar, sort selector (Featured, Price Low-High, Price High-Low), product cards with wishlist heart toggle and inline SVG geometric product art, Product Detail modal with size/color selection and Add to Cart, slide-up Cart drawer with quantity +/- controls, promo code support (SAVE10), subtotal/tax/total math, and working multi-step Checkout confirmation screen showing order receipt. Persist cart and wishlist in localStorage wrapped in try/catch. Zero alerts.',
  },
  {
    id: 'play-store',
    title: 'Play Store',
    category: 'Marketplace',
    summary: 'App discovery hub with featured carousel, top charts, install progress simulation, ratings, and Installed tab.',
    accent: '#8B5CF6',
    previewKind: 'playstore',
    prompt:
      'Build a mobile-first App Store / Play Store app called NovaPlay with a sleek dark obsidian surface and purple/yellow accents. Include bottom tabs for Games, Apps, Charts, Search, and Library. Features: featured spotlight banner, category filter tabs, app cards with inline SVG app icons, ratings, size metadata, working Install button that animates a progress bar and switches to Open/Uninstall, full App Detail sheet with screenshots strip, description, and user review submission form that adds real reviews, live Search page, and Library tab showing installed apps and update buttons. Persist installed state and reviews in localStorage wrapped in try/catch.',
  },
  {
    id: 'chat-app',
    title: 'Chat App',
    category: 'Messaging',
    summary: 'Multi-thread messenger with unread filters, live typing indicator, smart auto-reply, reactions, and new chat.',
    accent: '#C084FC',
    previewKind: 'chat',
    prompt:
      'Build a mobile-first modern Chat App called SignalRoom with a crisp black, violet, and yellow design. Include a conversation list with search, unread filter toggle, online indicators, and a working New Chat modal. Tapping a conversation opens the full thread view with sticky header, back button, message bubbles, timestamp grouping, emoji reaction picker on each message, voice note UI mock toggle, and a live message input that appends your message and triggers a realistic contextual reply after a short typing indicator. Include a Settings tab for notification toggles and display name edit. Persist conversations in localStorage wrapped in try/catch. No alerts.',
  },
  {
    id: 'business-website',
    title: 'Business Website',
    category: 'Marketing',
    summary: 'Responsive agency site with hero, services switcher, case studies filter, pricing calculator, FAQ, and contact form.',
    accent: '#EAB308',
    previewKind: 'business',
    prompt:
      'Build a responsive, mobile-first Business Website for an architectural & digital product studio called Kestrel Studio using a bold obsidian black, muted purple, and crisp yellow editorial aesthetic. Include a clean single-row sticky navigation bar with smooth section scrolling and mobile drawer menu, strong hero section with primary CTA, interactive Services tab switcher, filterable Case Studies grid with expandable detail modal, transparent Pricing toggle (Monthly / Project) with interactive scope estimator, expandable FAQ accordion, client testimonial carousel, and a working Contact Inquiry form with inline validation and instant confirmation banner. No external image URLs, no alerts.',
  },
  {
    id: 'live-football-scores',
    title: 'Live Football Scores',
    category: 'Sports',
    summary: 'Real-time soccer scoreboard using the public ESPN API for 6 top leagues with 60s auto-refresh and zero fake data.',
    accent: '#FACC15',
    previewKind: 'football',
    prompt:
      'Build a mobile-first Live Football Scores app using the free ESPN public scoreboard API with no API key required: https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard. Include league switcher buttons for eng.1 (Premier League), esp.1 (LaLiga), ger.1 (Bundesliga), ita.1 (Serie A), fra.1 (Ligue 1), and uefa.champions (Champions League). Fetch real data only and display team names, real scores, match status/clock, and match date. Auto refresh every 60 seconds with a manual Refresh button. Remove all fake fallback scores completely and never invent matches or scores. If a fetch fails, display only the error message and a Retry button with no sample matches. Return one complete self-contained HTML file with inline CSS and plain JavaScript, no alerts.',
  },
];
