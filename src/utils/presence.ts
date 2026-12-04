import { User, UserSessionInfo } from '../types';

export const PRESENCE_STALE_MS = 45_000;

export const TAB_DISPLAY_LABELS: Record<string, string> = {
  dashboard: 'Dashboard & Monitoring',
  walas: 'Menu Wali Kelas',
  scanner: 'Pindai QR Code',
  presensi: 'Presensi Harian',
  organisasi: 'Absensi Organisasi (OSIS)',
  izin_sakit_alpa: 'Input Izin / Sakit / Alpa',
  rekap: 'Rekap Bulanan (PDF/XLS)',
  pengumuman: 'Pengumuman & Catatan',
  database: 'Database & Upload Bersama',
  drive: 'Arsip Google Drive',
  siswa: 'Pengelolaan Siswa',
  kategori: 'Kategori & Jadwal Sesi',
  notifikasi: 'Notifikasi Orang Tua',
  sync: 'Sinkronisasi API Pusat',
  akses: 'Kontrol & Kelola Admin',
};

export function getTabDisplayLabel(tabId?: string): string {
  if (!tabId) return 'Dashboard & Monitoring';
  return TAB_DISPLAY_LABELS[tabId] || tabId;
}

export interface UserPresenceSummary {
  isOnline: boolean;
  activeSessions: UserSessionInfo[];
  activeSessionCount: number;
  isMultiLogin: boolean;
  isSplitScreen: boolean;
  currentTab?: string;
  currentTabLabel?: string;
}

export function getUserPresenceSummary(
  user: User,
  currentUserId: string,
  nowMs: number = Date.now(),
  currentSessionActiveOverride?: boolean
): UserPresenceSummary {
  const sessionMap = user.activeSessions || {};
  const sessionList = Object.values(sessionMap);

  const activeSessions = sessionList
    .filter((s) => {
      if (!s || !s.isActive) return false;
      if (!s.lastSeenAt) return true;
      const parsed = Date.parse(s.lastSeenAt);
      if (Number.isNaN(parsed)) return true;
      return nowMs - parsed <= PRESENCE_STALE_MS;
    })
    .sort((a, b) => (b.lastSeenAt || '').localeCompare(a.lastSeenAt || ''));

  if (sessionList.length > 0) {
    const isSelf = user.id === currentUserId;
    const isOnline =
      activeSessions.length > 0 || (isSelf && currentSessionActiveOverride === true);
    const activeSessionCount = Math.max(
      activeSessions.length,
      isSelf && currentSessionActiveOverride === true ? 1 : 0
    );
    const isMultiLogin = activeSessionCount >= 2;
    const isSplitScreen =
      activeSessions.some((s) => s.isSplitScreen === true) ||
      (isOnline && user.isSplitScreen === true);

    const latestActive = activeSessions[0];
    const currentTab = isOnline ? latestActive?.currentTab || user.currentTab : undefined;
    const currentTabLabel = isOnline
      ? latestActive?.currentTabLabel ||
        user.currentTabLabel ||
        (currentTab ? getTabDisplayLabel(currentTab) : undefined)
      : undefined;

    return {
      isOnline,
      activeSessions,
      activeSessionCount,
      isMultiLogin,
      isSplitScreen,
      currentTab,
      currentTabLabel,
    };
  }

  // Fallback for legacy user docs without activeSessions map
  const isSelf = user.id === currentUserId;
  const freshHeartbeat =
    !user.lastSeenAt ||
    Number.isNaN(Date.parse(user.lastSeenAt)) ||
    nowMs - Date.parse(user.lastSeenAt) <= PRESENCE_STALE_MS;
  const isOnline =
    (isSelf && currentSessionActiveOverride === true) ||
    (user.isOnline === true && freshHeartbeat);

  const currentTab = isOnline ? user.currentTab : undefined;
  const currentTabLabel = isOnline
    ? user.currentTabLabel || (currentTab ? getTabDisplayLabel(currentTab) : undefined)
    : undefined;

  return {
    isOnline,
    activeSessions: [],
    activeSessionCount: isOnline ? 1 : 0,
    isMultiLogin: false,
    isSplitScreen: isOnline && user.isSplitScreen === true,
    currentTab,
    currentTabLabel,
  };
}

export function detectSplitScreen(): { isSplit: boolean; screenInfo: string } {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { isSplit: false, screenInfo: '' };
  }
  const innerW = window.innerWidth || 0;
  const innerH = window.innerHeight || 0;
  const outerW = window.outerWidth || innerW;
  const outerH = window.outerHeight || innerH;
  const availW = window.screen?.availWidth || innerW;
  const availH = window.screen?.availHeight || innerH;

  const screenInfo = `${innerW}x${innerH} (Layar ${availW}x${availH})`;

  if (availW <= 0 || availH <= 0) {
    return { isSplit: false, screenInfo };
  }

  const activeTag = document.activeElement?.tagName;
  const isTypingInInput = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

  // Desktop / large tablet split-screen check
  if (availW >= 900) {
    const narrowWindow = outerW < availW * 0.8 || innerW < availW * 0.76;
    const shortWindow = outerH < availH * 0.72;
    return { isSplit: narrowWindow || shortWindow, screenInfo };
  }

  // Mobile / small tablet split-screen check (ignore vertical shrink caused by virtual keyboard)
  const horizontalSplit = innerW < availW * 0.78;
  const verticalSplit = !isTypingInInput && innerH < availH * 0.68;
  return { isSplit: horizontalSplit || verticalSplit, screenInfo };
}

export function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Browser';
  const ua = navigator.userAgent || '';
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
    ? 'iOS'
    : /Windows/i.test(ua)
    ? 'Windows'
    : /Mac/i.test(ua)
    ? 'macOS'
    : /Linux/i.test(ua)
    ? 'Linux'
    : 'Perangkat';
  const browser = /Edg/i.test(ua)
    ? 'Edge'
    : /Chrome/i.test(ua)
    ? 'Chrome'
    : /Firefox/i.test(ua)
    ? 'Firefox'
    : /Safari/i.test(ua)
    ? 'Safari'
    : 'Browser';
  return `${browser} · ${os}`;
}
