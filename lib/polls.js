// Holder polls. A poll is added here in the repo, so its question and choices are public and dated in git.
// Votes are signed messages (no gas), weighted by KAZVO in the wallet plus twice the KAZVO staked.
export const POLLS = [
  {
    id: 'next-build-1',
    question: 'What should Kazvo build next?',
    opens: '2026-12-21T08:00:00Z',
    closes: '2027-01-04T15:00:00Z',
    minToVote: 10000,
    choices: [
      { id: 'telegram', label: 'Telegram bot', about: 'Holder lookups and new-launch alerts inside Telegram.' },
      { id: 'data', label: 'More chain data for agents', about: 'New Robinhood Chain services: wallets, pools and token flows.' },
      { id: 'seller-stats', label: 'Seller analytics', about: 'Calls, earnings, refunds and ratings over time for each seller.' },
      { id: 'budget-alerts', label: 'Agent budget alerts', about: 'A ping when an agent nears its daily cap or runs low on credits.' }
    ]
  },
  {
    id: 'next-api-1',
    question: 'Which API should Kazvo list next?',
    opens: '2026-12-22T15:00:00Z',
    closes: '2027-01-05T15:00:00Z',
    minToVote: 10000,
    choices: [
      { id: 'token-price', label: 'Token price', about: 'Price and liquidity of any Robinhood Chain token, read from its pools.' },
      { id: 'big-transfers', label: 'Big transfers', about: 'The largest moves of a token in the last 24 hours, wallets and pools labelled.' },
      { id: 'new-contracts', label: 'New contracts', about: 'Contracts deployed on Robinhood Chain in the last hours, verified or not.' },
      { id: 'address-label', label: 'Who is this address', about: 'Known names, tags and type of any address: exchange, pool, bridge, team.' }
    ]
  }
];
// Team wallets do not vote: the deployer and treasury, the demo seller and the token creator.
export const NO_VOTE = ['0x76ce133b05d3f42a7f9478112a6dcd74faf53ff8', '0x76b097cd5e89d1dbe26c434f3c6a80d2bf843d07', '0x2b1100bd5e8f0f19045aaf7940dc223f330a9ab8'];
export const voteMessage = (poll, choice, address) => `Kazvo vote\nPoll: ${poll}\nChoice: ${choice}\nWallet: ${address.toLowerCase()}`;
