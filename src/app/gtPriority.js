// While the Coin Analyzer is open its chart gets this browser's GeckoTerminal allowance
// (~30 requests/minute per visitor): background loaders (table sparklines, coin discovery)
// wait until it closes.
let focused = 0;
export const setChartFocus = (on) => {
  focused = Math.max(0, focused + (on ? 1 : -1));
};
export const chartFocused = () => focused > 0;
export async function waitWhileChartOpen() {
  while (focused > 0) await new Promise((r) => setTimeout(r, 1000));
}
