import type { DeviceInfo, PlatformBrowser, PlatformOS } from '../../hooks/usePwaInstall';

export type StepVisualKind =
  | 'safari'
  | 'open-safari'
  | 'browser'
  | 'share'
  | 'add-home'
  | 'web-app'
  | 'add'
  | 'menu'
  | 'install-row'
  | 'home-icon'
  | 'address-bar'
  | 'desktop-install'
  | 'app-window'
  | 'link'
  | 'info';

export type GuideStep = {
  title: string;
  text: string;
  visual: StepVisualKind;
};

export type Guide = {
  eyebrow: string;
  title: string;
  description: string;
  note: string;
  steps: GuideStep[];
  cta: string;
  /** Show the "open in Safari" tip with a copy-link button. */
  showSafariTip?: boolean;
  /** Show the copy-link card (for in-app browsers). */
  showCopyLink?: boolean;
};

const BROWSER_NAMES: Record<PlatformBrowser, string> = {
  chrome: 'Google Chrome',
  edge: 'Microsoft Edge',
  samsung: 'Samsung Internet',
  firefox: 'Firefox',
  safari: 'Safari',
  opera: 'Opera',
  brave: 'Brave',
  other: 'your browser',
};

const OS_NAMES: Record<PlatformOS, string> = {
  android: 'Android',
  ios: 'iOS',
  ipados: 'iPadOS',
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
  chromeos: 'ChromeOS',
  other: 'this device',
};

const SAFARI_STEPS = (ipad: boolean): GuideStep[] => [
  {
    title: 'Open TuitionBook in Safari',
    text: 'Open this page in Safari. If you are in another browser, switch to Safari first.',
    visual: 'safari',
  },
  {
    title: 'Tap the Share button',
    text: ipad
      ? "Tap Share in Safari's toolbar at the top right (a square with an upward arrow). On compact tabs, tap ••• next to the address bar first."
      : "Tap Share in Safari's toolbar (a square with an upward arrow). If you do not see it, tap ••• or the three lines next to the address bar, then tap Share.",
    visual: 'share',
  },
  {
    title: 'Find and select “Add to Home Screen”',
    text: 'Scroll the share sheet and tap Add to Home Screen. On iOS 26 and later, tap View More first if you do not see it.',
    visual: 'add-home',
  },
  {
    title: 'Enable “Open as Web App” if that option is available',
    text: 'Keep Open as Web App turned on if it is shown. On older iOS versions this option may not appear.',
    visual: 'web-app',
  },
  {
    title: 'Tap “Add”',
    text: 'Tap Add at the top right. TuitionBook appears on your Home Screen like an app.',
    visual: 'add',
  },
];

/** The right guide for every platform and browser. */
export function buildGuide(platform: DeviceInfo): Guide {
  const browserName = BROWSER_NAMES[platform.browser];
  const osName = OS_NAMES[platform.os];

  // In-app browser on iPhone or iPad: no Add to Home Screen inside the app.
  if (platform.isIos && platform.inApp) {
    return {
      eyebrow: 'Add to Home Screen',
      title: 'Open in Safari to install',
      description: 'Add TuitionBook to your Home Screen for a convenient app-like experience.',
      note: 'This in-app browser cannot add apps to the Home Screen. Open this page in Safari, then use the Share menu.',
      steps: [
        {
          title: 'Open this page in Safari',
          text: 'Tap the menu (⋯ or Share) in this app and choose Open in browser or Open in Safari.',
          visual: 'open-safari',
        },
        {
          title: 'Copy the link if needed',
          text: 'If there is no Open in Safari option, copy the link below and paste it into Safari.',
          visual: 'link',
        },
        {
          title: 'Tap the Share button',
          text: "In Safari, tap Share in the toolbar (a square with an upward arrow).",
          visual: 'share',
        },
        {
          title: 'Select “Add to Home Screen”',
          text: 'Scroll the share sheet, tap Add to Home Screen (tap View More first on iOS 26 and later), keep Open as Web App on, then tap Add.',
          visual: 'add-home',
        },
      ],
      showCopyLink: true,
      cta: 'Got it',
    };
  }

  // iPhone / iPad in Safari.
  if (platform.isIos && platform.browser === 'safari') {
    return {
      eyebrow: 'Add to Home Screen',
      title: 'Install TuitionBook',
      description: 'Add TuitionBook to your Home Screen for a convenient app-like experience.',
      note: "iPhone and iPad install apps through Safari's Share menu. A website cannot open the install dialog by itself.",
      steps: SAFARI_STEPS(platform.device === 'ipad'),
      cta: 'Got it',
    };
  }

  // iPhone / iPad in Chrome, Edge, Firefox, Brave, Opera or another browser.
  if (platform.isIos) {
    let shareText = 'Open the browser Share menu (a square with an upward arrow).';
    if (platform.browser === 'chrome') {
      shareText = 'Tap Share (the square with an upward arrow) to the right of the address bar.';
    } else if (platform.browser === 'edge') {
      shareText = 'Tap the menu button, then tap Share.';
    } else if (platform.browser === 'firefox') {
      shareText = 'Tap the Share icon in the address bar, or open the menu and choose Share.';
    } else if (platform.browser === 'brave') {
      shareText = 'Tap the Share button in the toolbar, or open the menu and choose Share.';
    } else if (platform.browser === 'opera') {
      shareText = 'Tap the menu button, then tap Share.';
    }

    return {
      eyebrow: 'Add to Home Screen',
      title: 'Install TuitionBook',
      description: 'Add TuitionBook to your Home Screen for a convenient app-like experience.',
      note: `On iPhone and iPad, apps are added through the Share menu. ${browserName} supports Add to Home Screen on iOS and iPadOS 16.4 and later. Safari gives the most consistent install experience.`,
      steps: [
        {
          title: `Open TuitionBook in ${browserName}`,
          text: `You are already here in ${browserName}. Continue with these steps, or switch to Safari for the same option.`,
          visual: 'browser',
        },
        { title: 'Tap the Share button', text: shareText, visual: 'share' },
        {
          title: 'Find and select “Add to Home Screen”',
          text: 'Scroll the share sheet and tap Add to Home Screen. On iOS 26 and later, tap View More first if you do not see it.',
          visual: 'add-home',
        },
        {
          title: 'Enable “Open as Web App” if available',
          text: 'Keep Open as Web App turned on if it is shown. On older iOS versions this option may not appear.',
          visual: 'web-app',
        },
        {
          title: 'Tap “Add”',
          text: 'TuitionBook appears on your Home Screen like an app.',
          visual: 'add',
        },
      ],
      showSafariTip: true,
      showCopyLink: true,
      cta: 'Got it',
    };
  }

  // Android in an in-app browser.
  if (platform.isAndroid && platform.inApp) {
    return {
      eyebrow: 'Install app',
      title: 'Open in your browser to install',
      description: 'Add TuitionBook to your Home screen for a fast, app-like experience.',
      note: 'This in-app browser cannot install apps. Open this page in Chrome or another browser first.',
      steps: [
        {
          title: 'Open this page in your browser',
          text: 'Tap the menu (⋮) in this app and choose Open in browser or Open in Chrome.',
          visual: 'menu',
        },
        {
          title: 'Copy the link if needed',
          text: 'If there is no Open in browser option, copy the link below and paste it into Chrome.',
          visual: 'link',
        },
        {
          title: 'Install from the browser menu',
          text: 'In the browser, tap the menu (⋮) and choose Install app or Add to Home screen, then tap Install or Add.',
          visual: 'install-row',
        },
      ],
      showCopyLink: true,
      cta: 'Got it',
    };
  }

  // Android browsers without the native prompt.
  if (platform.isAndroid) {
    let openMenu = 'Tap the browser menu (⋮).';
    let pickOption = 'Tap Install app or Add to Home screen.';
    if (platform.browser === 'chrome') {
      openMenu = 'Tap the three-dot menu (⋮) at the top right.';
      pickOption = 'Tap Install app or Add to Home screen.';
    } else if (platform.browser === 'samsung') {
      openMenu = 'Tap the menu (☰) at the bottom right of Samsung Internet.';
      pickOption = 'Tap Add page to, then Home screen.';
    } else if (platform.browser === 'edge') {
      openMenu = 'Tap the menu (≡) at the bottom of Microsoft Edge.';
      pickOption = 'Tap Add to phone.';
    } else if (platform.browser === 'firefox') {
      openMenu = 'Tap the browser menu (⋮).';
      pickOption = 'Tap Install (or Add to Home screen).';
    } else if (platform.browser === 'brave' || platform.browser === 'opera') {
      openMenu = 'Tap the browser menu.';
      pickOption = 'Tap Install app or Add to Home screen.';
    }
    return {
      eyebrow: 'Install app',
      title: 'Install TuitionBook',
      description: 'Add TuitionBook to your Home screen for a fast, app-like experience.',
      note: 'Your browser did not show the native install prompt. You can install TuitionBook from the browser menu. On supported Chromium browsers, the native Install prompt appears automatically when available.',
      steps: [
        { title: 'Open the browser menu', text: openMenu, visual: 'menu' },
        { title: 'Choose the install option', text: pickOption, visual: 'install-row' },
        {
          title: 'Tap Install or Add',
          text: 'TuitionBook appears on your Home screen like an app.',
          visual: 'home-icon',
        },
      ],
      cta: 'Got it',
    };
  }

  // Desktop Safari on macOS: Add to Dock.
  if (platform.isDesktop && platform.os === 'macos' && platform.browser === 'safari') {
    return {
      eyebrow: 'Install app',
      title: 'Install TuitionBook',
      description: 'Install TuitionBook as a desktop app. It opens in its own window, without browser tabs.',
      note: 'Safari adds web apps to the Dock from the File menu. This needs macOS Sonoma (14) or later.',
      steps: [
        {
          title: 'Open the File menu',
          text: 'In Safari, click File in the menu bar at the top of the screen.',
          visual: 'menu',
        },
        {
          title: 'Choose Add to Dock',
          text: 'Select Add to Dock from the menu.',
          visual: 'desktop-install',
        },
        {
          title: 'Click Add',
          text: 'TuitionBook appears in the Dock and opens in its own window like an app.',
          visual: 'app-window',
        },
      ],
      cta: 'Got it',
    };
  }

  // Desktop Chromium browsers without a captured prompt.
  if (platform.isDesktop && platform.isChromium) {
    let optionText =
      'In the menu, choose Install TuitionBook or Install this site as an app.';
    if (platform.browser === 'chrome') {
      optionText =
        'In the menu, choose Install TuitionBook. On some versions it is under Cast, save and share or Save and share.';
    } else if (platform.browser === 'edge') {
      optionText = 'In the menu, choose Apps, then Install this site as an app.';
    }
    return {
      eyebrow: 'Install app',
      title: 'Install TuitionBook',
      description: 'Install TuitionBook as a desktop app. It opens in its own window, without browser tabs.',
      note: 'Your browser did not show its install prompt. You can still install TuitionBook from the browser interface. Installation needs a secure HTTPS connection.',
      steps: [
        {
          title: 'Look for the install icon',
          text: 'Look at the right side of the address bar for an install icon (a small screen). You can also open the browser menu.',
          visual: 'address-bar',
        },
        { title: 'Choose Install TuitionBook', text: optionText, visual: 'desktop-install' },
        {
          title: 'Confirm the install',
          text: 'Click Install. TuitionBook opens in its own window and appears in your app list.',
          visual: 'app-window',
        },
      ],
      cta: 'Got it',
    };
  }

  // Firefox desktop and other browsers with no install path.
  return {
    eyebrow: 'Install app',
    title: 'Install TuitionBook',
    description: 'TuitionBook works in this browser tab. App installation is not available in this browser.',
    note: `${browserName} on ${osName} does not offer app installation for websites. Use Chrome, Edge or Safari on this computer to install TuitionBook, or keep using it in this browser.`,
    steps: [
      {
        title: 'Use a supported browser',
        text:
          platform.os === 'macos'
            ? 'Open this page in Google Chrome, Microsoft Edge or Safari 17 or later.'
            : 'Open this page in Google Chrome or Microsoft Edge.',
        visual: 'app-window',
      },
      {
        title: 'Install from that browser',
        text: 'Click “Install for free” again. That browser opens its own install prompt or shows the right steps.',
        visual: 'install-row',
      },
      {
        title: 'Keep using this browser',
        text: 'All TuitionBook features work in this browser too. You do not need to install the app to use them.',
        visual: 'info',
      },
    ],
    cta: 'Got it',
  };
}

export function browserNameOf(platform: DeviceInfo) {
  return BROWSER_NAMES[platform.browser];
}

export function originText(origin: string) {
  return origin.replace(/^https?:\/\//, '').replace(/\/$/, '');
}
