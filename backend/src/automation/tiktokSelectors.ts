/**
 * ============================================================================
 * ISOLASI SELECTOR TIKTOK WEB (src/automation/tiktokSelectors.ts)
 * ============================================================================
 * Semua CSS / ARIA / XPath selector TikTok Web dikumpulkan di satu file ini
 * agar mudah diperbarui jika TikTok mengubah struktur DOM-nya.
 *
 * CARA MEMPERBARUI SELECTOR:
 * 1. Buka https://www.tiktok.com/messages di Chrome sambil login akun TikTok.
 * 2. Klik kanan elemen (misal kolom chat, tombol kirim, kotak pencarian) -> Inspect.
 * 3. Cari atribut stabil seperti `data-e2e="..."`, `aria-label="..."`, atau `role="..."`.
 * 4. Tambahkan selector baru ke urutan paling atas di array terkait di bawah ini.
 *    Engine akan mencoba setiap selector secara berurutan (fallback chain).
 */

export const TIKTOK_URLS = {
  home: 'https://www.tiktok.com/',
  messages: 'https://www.tiktok.com/messages',
  profile: (username: string) => `https://www.tiktok.com/@${username}`,
};

export const TIKTOK_SELECTORS = {
  /** Indikator bahwa akun SUDAH login (muncul di header / sidebar) */
  loggedInIndicators: [
    '[data-e2e="profile-icon"]',
    '[data-e2e="nav-profile"]',
    '[data-e2e="inbox-icon"]',
    '[data-e2e="messages-icon"]',
    'a[href*="/messages"]',
  ],

  /** Indikator bahwa akun BELUM login / session expired */
  loggedOutIndicators: [
    '[data-e2e="top-login-button"]',
    'button[data-e2e="login-button"]',
    'form[action*="login"]',
    'div[id="loginContainer"]',
  ],

  /** Indikator CAPTCHA / Puzzle / Checkpoint verifikasi */
  captchaAndCheckpointIndicators: [
    '#captcha-verify-image',
    '.captcha_verify_container',
    '[id*="captcha"]',
    '[class*="captcha-verify"]',
    'iframe[src*="captcha"]',
    'iframe[src*="verify"]',
    '[data-e2e="verify-modal"]',
  ],

  /** Tombol "Message" di halaman profil teman (@username) */
  profileMessageButton: [
    '[data-e2e="message-button"]',
    'button:has-text("Message")',
    'a:has-text("Message")',
    'button:has-text("Pesan")',
    'a:has-text("Pesan")',
  ],

  /** Kolom pencarian percakapan di halaman /messages */
  dmSearchInput: [
    '[data-e2e="chat-search-input"]',
    'input[placeholder*="Search"]',
    'input[placeholder*="Cari"]',
  ],

  /** Item hasil daftar percakapan di sidebar /messages */
  dmConversationItemByUsername: (username: string) => [
    `[data-e2e="chat-list-item"]:has-text("${username}")`,
    `a[href*="${username}"]`,
    `div[role="listitem"]:has-text("${username}")`,
  ],

  /** Area input teks pesan DM (contenteditable / Draft.js / Lexical editor) */
  dmMessageInput: [
    '[data-e2e="message-input-area"] [contenteditable="true"]',
    '[data-e2e="message-input-area"] textarea',
    'div[role="textbox"][contenteditable="true"]',
    'div.public-DraftEditor-content[contenteditable="true"]',
    'textarea[placeholder*="Send a message"]',
    'textarea[placeholder*="Kirim pesan"]',
  ],

  /** Tombol kirim pesan DM (fallback selain menekan Enter) */
  dmSendButton: [
    '[data-e2e="message-send"]',
    'button[aria-label*="Send"]',
    'button[aria-label*="Kirim"]',
    'svg[data-e2e="message-send"]',
  ],

  /** Indikator pesan tidak bisa dikirim (akun privat / bukan mutual / diblokir) */
  dmBlockedOrRestrictedIndicators: [
    'text="You can\'t send messages to this account"',
    'text="Anda tidak dapat mengirim pesan ke akun ini"',
    'text="Follow each other to send messages"',
    'text="Saling mengikuti untuk mengirim pesan"',
  ],
};
