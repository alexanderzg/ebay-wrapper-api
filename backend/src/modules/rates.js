let cached;
let expiresAt = 0;

export async function rates() {
    if (cached && Date.now() < expiresAt) return cached;

    const response = await fetch(
        'https://api.frankfurter.dev/v2/rates?base=USD&quotes=EUR,PEN',
        {
            signal: AbortSignal.timeout(10000)
        }
    );

    if (!response.ok) throw new Error('Currency service unavailable');

    const data = await response.json();

    cached = {
        base: 'USD',
        date: data[0]?.date,
        rates: Object.fromEntries(
            data.map(item => [item.quote, item.rate])
        )
    };

    expiresAt = Date.now() + 3600000;
    return cached;
}