<script>
	export let variant = 'stalks';
	export let className = '';
</script>

{#if variant === 'stalks'}
	<!-- Minimal botanical sugarcane stalk & leaf line-art -->
	<svg
		class="pointer-events-none select-none {className}"
		viewBox="0 0 220 180"
		fill="none"
		stroke="currentColor"
		stroke-width="1.2"
		aria-hidden="true"
	>
		<path d="M150 180V28" />
		<path d="M144 140h12" />
		<path d="M144 102h12" />
		<path d="M144 64h12" />
		<path d="M150 102c8-22 30-35 56-32-12 22-32 34-56 32z" fill="currentColor" fill-opacity="0.06" />
		<path d="M150 64c-10-20-32-30-56-26 12 20 32 28 56 26z" fill="currentColor" fill-opacity="0.06" />
		<path d="M185 180V66" opacity="0.65" />
		<path d="M180 144h10" opacity="0.65" />
		<path d="M180 108h10" opacity="0.65" />
		<path d="M185 108c6-16 20-26 34-24-8 16-20 24-34 24z" opacity="0.65" />
	</svg>
{:else}
	<!-- Flowing terraced field contour lines -->
	<svg
		class="pointer-events-none select-none {className}"
		viewBox="0 0 400 120"
		fill="none"
		stroke="currentColor"
		stroke-width="1"
		preserveAspectRatio="none"
		aria-hidden="true"
	>
		<path d="M0 95 Q110 65 220 88 T400 72" opacity="0.35" />
		<path d="M0 110 Q140 82 260 102 T400 88" opacity="0.25" />
		<path d="M0 78 Q95 48 205 70 T400 54" opacity="0.2" />
	</svg>
{/if}
