// app/lib/errors.ts : turns wallet, Blockfrost and contract errors into a sentence people can act on.

/** Everything the error says, whatever its shape. Wallets throw plain objects like { code, info }. */
export function errorText(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object") {
    const { info, message } = e as { info?: unknown; message?: unknown };
    if (typeof info === "string" && info) return info;
    if (typeof message === "string" && message) return message;
    return JSON.stringify(e);
  }
  return String(e);
}

export const isSpentCoinError = (text: string) =>
  /inputs are spent|BadInputsUTxO|already been included|missing from UTxO set/i.test(text);

export function plainError(e: unknown): string {
  const text = errorText(e);
  if (/declin|user (rejected|cancel)|cancel+ed by|refused to sign/i.test(text)) {
    return "You cancelled it in the wallet. Nothing was sent.";
  }
  if (isSpentCoinError(text)) {
    return "An earlier transaction is still being confirmed on Cardano. Nothing was paid this time. Wait a minute, then try again.";
  }
  if (/insufficient|fully depleted|not enough (funds|ada)|ValueNotConserved/i.test(text)) {
    return "This wallet doesn't have enough tLKR or tADA for this transaction. Nothing was sent.";
  }
  if (/ScriptFailures|EvaluationFailure|evaluation failed/i.test(text)) {
    return "The contract refused this transaction, so nothing was sent. Refresh the page and check that the lots are still there.";
  }
  if (/failed to fetch|network ?error|ECONN|ETIMEDOUT|too many requests|"?status_code"?:\s*(429|5\d\d)/i.test(text)) {
    return "Couldn't reach Cardano or the app's server. Check your internet connection and try again.";
  }
  // raw data dumps mean nothing to the person reading them
  if (text.length > 300 || /[{}]/.test(text)) {
    return "Cardano refused this transaction, so nothing was sent. Wait a minute, refresh the page and try again.";
  }
  return text;
}
