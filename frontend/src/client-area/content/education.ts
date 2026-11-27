/**
 * The Education section's lessons. Plain data: a lesson is a title, a level,
 * an estimated reading time and a few short sections. Kept general and
 * product-neutral on purpose — nothing here is advice about what to trade.
 */

export type LessonLevel = 'beginner' | 'intermediate' | 'platform';

export interface Lesson {
  id: string;
  title: string;
  level: LessonLevel;
  minutes: number;
  summary: string;
  sections: { heading: string; paragraphs: string[] }[];
}

export const LESSONS: readonly Lesson[] = [
  {
    id: 'how-a-trade-works',
    title: 'How a trade works',
    level: 'beginner',
    minutes: 6,
    summary: 'Prices, pips, lots and the spread: what you are buying and what it costs.',
    sections: [
      {
        heading: 'Two prices, one market',
        paragraphs: [
          'Every instrument is quoted with two prices. The bid is what you can sell at; the ask is what you can buy at. The gap between them is the spread, and it is the first cost of every trade: a position opened and closed at once loses exactly the spread.',
          'A buy (long) position profits when the price rises, a sell (short) position when it falls. You can open either at any time; you do not need to own anything to sell.',
        ],
      },
      {
        heading: 'Pips and lots',
        paragraphs: [
          'A pip is the standard step of a price: 0.0001 for most currency pairs, 0.01 for pairs quoted in Japanese yen. Prices often show one more digit, a fraction of a pip.',
          'Size is measured in lots. One standard lot of a currency pair is 100,000 units of the base currency, so one pip on EURUSD is worth about 10 USD per lot. 0.1 lot moves 1 USD per pip, 0.01 lot 0.10 USD.',
        ],
      },
      {
        heading: 'What a result is made of',
        paragraphs: [
          'Profit or loss = price difference × size, plus swap (an overnight financing charge or credit for positions held past the daily rollover) and any commission. The terminal shows all three for every closed trade.',
        ],
      },
    ],
  },
  {
    id: 'margin-and-leverage',
    title: 'Margin, leverage and stop-out',
    level: 'beginner',
    minutes: 7,
    summary:
      'Why a small deposit can hold a large position, and the level at which positions close.',
    sections: [
      {
        heading: 'Margin is a deposit, not a cost',
        paragraphs: [
          'Opening a position sets aside part of your balance as margin. With 1:100 leverage, a position worth 100,000 USD needs 1,000 USD of margin. The margin returns to you when the position closes; what you gain or lose is the price movement.',
          'Leverage multiplies exposure, not skill: the same 1% move that earns 1,000 USD on that position can lose it just as fast.',
        ],
      },
      {
        heading: 'Equity, free margin and margin level',
        paragraphs: [
          'Equity is your balance plus the floating result of open positions. Free margin is equity minus the margin in use — what is left to open new positions or absorb losses.',
          'Margin level = equity ÷ margin × 100%. It is the number to watch: when it falls, your positions have less room.',
        ],
      },
      {
        heading: 'Margin call and stop-out',
        paragraphs: [
          'As margin level falls you first get a margin call, a warning. If it keeps falling to the stop-out level, the trading server closes positions — largest loss first — until the margin level recovers. Stop-out protects the account from going below zero; it does not choose a good moment to close.',
        ],
      },
    ],
  },
  {
    id: 'managing-risk',
    title: 'Managing risk',
    level: 'beginner',
    minutes: 6,
    summary: 'Size every position from what you are prepared to lose, before you open it.',
    sections: [
      {
        heading: 'Decide the loss first',
        paragraphs: [
          'Many traders cap the risk of any one trade at a small share of the account — 1% or 2% is common. On a 5,000 USD account, 1% is 50 USD.',
          'Put the stop loss where the trade idea is proven wrong, then size the position so that hitting it costs your chosen amount: 50 USD ÷ (25-pip stop × 10 USD per pip per lot) = 0.2 lot.',
        ],
      },
      {
        heading: 'Habits that help',
        paragraphs: [
          'Use a stop loss on every position. Avoid adding to a losing position. Expect slippage around major news, when prices can jump past your stop. Keep a record of each trade and why you took it — the history pages here export to CSV for that.',
          'Trading leveraged products carries a high risk of losing money. Only trade with money you can afford to lose.',
        ],
      },
    ],
  },
  {
    id: 'order-types',
    title: 'Order types',
    level: 'intermediate',
    minutes: 5,
    summary: 'Market, limit and stop orders, and the stop loss and take profit attached to them.',
    sections: [
      {
        heading: 'Market orders',
        paragraphs: [
          'A market order fills now, at the best price available. In a fast market that can differ slightly from the price on screen — that difference is slippage.',
        ],
      },
      {
        heading: 'Pending orders',
        paragraphs: [
          'A limit order waits for a better price: a buy limit below the market, a sell limit above it. A stop order waits for the price to break through a level: a buy stop above the market, a sell stop below it.',
          'Pending orders can carry an expiry. Until they fill they need no margin.',
        ],
      },
      {
        heading: 'Stop loss and take profit',
        paragraphs: [
          'A stop loss closes the position if the price moves against you to a set level; a take profit closes it when a target is reached. Both can be set when you open the position or changed later from the position list.',
        ],
      },
    ],
  },
  {
    id: 'reading-a-chart',
    title: 'Reading a chart',
    level: 'intermediate',
    minutes: 5,
    summary: 'Candles, timeframes and the few things worth reading from them.',
    sections: [
      {
        heading: 'Candles',
        paragraphs: [
          'Each candle covers one period of the chosen timeframe. The body spans the open and close; the wicks show the high and low. A candle that closed above its open is drawn in the rising colour.',
        ],
      },
      {
        heading: 'Timeframes',
        paragraphs: [
          'The same market looks different on a 5-minute chart and a daily one. Many traders decide the direction on a longer timeframe and time the entry on a shorter one.',
          'Support and resistance are price areas where the market has turned before. They are zones, not exact lines, and they break.',
        ],
      },
    ],
  },
  {
    id: 'using-the-web-terminal',
    title: 'Trading in the web terminal',
    level: 'platform',
    minutes: 4,
    summary:
      'A tour of the web terminal: the watchlist, the chart, the order ticket and your positions.',
    sections: [
      {
        heading: 'Opening it',
        paragraphs: [
          'Choose Trade on any account — on the dashboard, under Trading or in My accounts — and the terminal opens on that account, already signed in. Switch account from the account menu inside the terminal.',
        ],
      },
      {
        heading: 'Placing an order',
        paragraphs: [
          'Pick the instrument in the watchlist, set the volume in the order ticket, optionally a stop loss and take profit, and choose Buy or Sell. The ticket shows the margin the order needs before you confirm.',
          'Open positions, pending orders and the account figures (balance, equity, margin, free margin) are in the panel below the chart, with live results.',
        ],
      },
    ],
  },
  {
    id: 'trading-in-mt5',
    title: 'Trading in MetaTrader 5',
    level: 'platform',
    minutes: 3,
    summary: 'Logging in to the MT5 apps with your account number, trading password and server.',
    sections: [
      {
        heading: 'What you need',
        paragraphs: [
          'Your account number (under My accounts), its trading password (set or change it there) and the server name shown under Trading.',
          'In the MT5 app choose File › Login to Trade Account (desktop) or Settings › New Account (mobile), search for the server, then enter the number and password.',
        ],
      },
    ],
  },
  {
    id: 'keeping-your-account-secure',
    title: 'Keeping your account secure',
    level: 'platform',
    minutes: 4,
    summary: 'A strong password, two-step verification, and what we will never ask you for.',
    sections: [
      {
        heading: 'Protect the sign-in',
        paragraphs: [
          'Use a password you use nowhere else, and keep it out of notes and screenshots. Change it under Security: every other device is signed out at once.',
          'Turn on two-step verification under Security. An authenticator app adds a 6-digit code after your password; a passkey lets you sign in with your fingerprint, face or device PIN, and cannot be used on a fake site. Save the recovery codes you are given somewhere private: each lets you in once if you lose your phone.',
          'Security also lists every device signed in to your account and what happened on it recently. If anything looks unfamiliar, sign out the other devices, change your password straight away and contact support.',
        ],
      },
      {
        heading: 'Why some changes ask again',
        paragraphs: [
          'A withdrawal, new two-step settings, a new phone number or signing out your other devices asks you to confirm it is you, even though you are signed in. After a change to how you sign in or how we contact you, withdrawals pause for a day: if someone else made the change, that gives you time to stop them.',
        ],
      },
      {
        heading: 'What we never ask',
        paragraphs: [
          'We never ask for your password, a verification code or card details by phone, e-mail or chat. Deposits and withdrawals happen only on these pages — never on a link someone sends you.',
        ],
      },
    ],
  },
];

export const LEVEL_LABEL: Record<LessonLevel, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  platform: 'Platform guides',
};
