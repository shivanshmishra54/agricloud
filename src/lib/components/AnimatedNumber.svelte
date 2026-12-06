<script>
	import { onDestroy } from 'svelte';
	import { prefersReducedMotion } from '$lib/utils/formatters.js';

	export let value = null;
	export let decimals = 1;
	export let suffix = '';

	let displayValue = null;
	let rafId = null;

	$: handleValueChange(value);

	function handleValueChange(next) {
		if (rafId) cancelAnimationFrame(rafId);

		if (next === null || next === undefined || Number.isNaN(Number(next))) {
			displayValue = null;
			return;
		}

		const target = Number(next);
		if (prefersReducedMotion() || displayValue === null) {
			displayValue = target;
			return;
		}

		const startVal = Number(displayValue);
		if (Math.abs(target - startVal) < 0.001) {
			displayValue = target;
			return;
		}

		const duration = 380;
		const startTime = performance.now();

		const step = (now) => {
			const progress = Math.min(1, (now - startTime) / duration);
			const eased = 1 - Math.pow(1 - progress, 3);
			displayValue = startVal + (target - startVal) * eased;
			if (progress < 1) {
				rafId = requestAnimationFrame(step);
			} else {
				displayValue = target;
				rafId = null;
			}
		};

		rafId = requestAnimationFrame(step);
	}

	onDestroy(() => {
		if (rafId) cancelAnimationFrame(rafId);
	});
</script>

<span>
	{#if displayValue === null}
		—
	{:else}
		{displayValue.toFixed(decimals)}{suffix}
	{/if}
</span>
