let cached;
let expiresAt = 0;

export async function rates() {
    if (cached && Date.now() < expiresAt) return cached;
    const response = await fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR,GBP', {
        signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error('Currency service unavailable');
    cached = await response.json();
    expiresAt = Date.now() + 3600000;
    return cached;
}
