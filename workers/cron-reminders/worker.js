/**
 * Cron Worker for CloudMeet
 * - Every 15 minutes: process due reminders (email delivery is deferred in production)
 * - Same tick: check Google Calendar token health
 * - Report healthy checks and confirmed Google disconnects to Healthchecks.io
 */

async function pingWatchdog(url, failed) {
	if (!url) return;
	const base = String(url).replace(/\/$/, '');
	const target = failed ? `${base}/fail` : base;
	try {
		await fetch(target, { method: 'GET', redirect: 'follow' });
	} catch (err) {
		console.error('Healthcheck ping failed:', err);
	}
}

export default {
	async scheduled(event, env) {
		const secret = env.CRON_SECRET;
		const base = env.APP_URL;

		try {
			const remindersUrl = `${base}/api/cron/send-reminders?secret=${secret}`;
			const remindersResponse = await fetch(remindersUrl);
			const remindersResult = await remindersResponse.json();
			console.log('Cron reminder result:', remindersResult);
		} catch (err) {
			console.error('Cron reminder failed:', err);
		}

		try {
			const healthUrl = `${base}/api/cron/health?secret=${secret}`;
			const healthResponse = await fetch(healthUrl);
			const healthResult = await healthResponse.json();
			console.log('Cron health result:', healthResult);
			if (!healthResponse.ok) return;

			if (healthResult?.ok === true) {
				await pingWatchdog(env.HEALTHCHECK_URL, false);
			} else if (healthResult?.ok === false &&
				(healthResult.googleCalendar === 'missing_token' || healthResult.googleCalendar === 'invalid_grant')) {
				await pingWatchdog(env.HEALTHCHECK_URL, true);
			}
			// Other failures leave the watchdog waiting for a genuine success.
		} catch (err) {
			console.error('Cron health failed:', err);
		}
	}
};
