const zero = () => ({ input: 0, output: 0, reservedTokens: 0, requests: 0, unmeasuredRequests: 0 });

function change(counter = zero(), delta) {
  return Object.fromEntries(Object.entries(zero()).map(([key, value]) => [
    key, (counter[key] ?? value) + (delta[key] ?? 0),
  ]));
}

export function usageLedger(db, date = new Date()) {
  const day = date.toISOString().slice(0, 10), month = day.slice(0, 7);
  const ref = db.doc('aiUsage/' + month);
  function update(transaction, data, delta) {
    transaction.set(ref, {
      monthly: change(data.monthly, delta),
      days: { ...data.days, [day]: change(data.days?.[day], delta) },
    });
  }
  return {
    async read() {
      const data = (await ref.get()).data() ?? {};
      return { day, month, daily: data.days?.[day] ?? zero(), monthly: data.monthly ?? zero() };
    },
    reserve(tokens, limits) {
      return db.runTransaction(async transaction => {
        const data = (await transaction.get(ref)).data() ?? {};
        const total = ({ input = 0, output = 0, reservedTokens = 0 } = {}) => input + output + reservedTokens;
        if (total(data.days?.[day]) + tokens > limits.dailyTokens ||
            total(data.monthly) + tokens > limits.monthlyTokens) return false;
        update(transaction, data, { reservedTokens: tokens, requests: 1, unmeasuredRequests: 1 });
        return true;
      });
    },
    settle(tokens, usage) {
      return db.runTransaction(async transaction => {
        const data = (await transaction.get(ref)).data() ?? {};
        update(transaction, data, { ...usage, reservedTokens: -tokens, unmeasuredRequests: -1 });
      });
    },
  };
}
