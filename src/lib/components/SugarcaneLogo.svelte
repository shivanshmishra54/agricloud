<script>
	export let collapsed = false;
	export let light = false;
</script>

<div class="inline-flex items-center gap-2.5 select-none">
	<div
		class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors duration-200 {light
			? 'bg-white/15 text-white border border-white/20'
			: 'bg-[#1B4332] text-[#FAF8F3] shadow-sm'}"
	>
		<!-- Minimalist sugarcane stalk & dual-leaf emblem -->
		<svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			<!-- Segmented sugarcane stalk -->
			<path d="M12 21V4" />
			<path d="M9.5 16.5h5" />
			<path d="M9.5 11.5h5" />
			<!-- Arching sugarcane leaves -->
			<path d="M12 11.5C12 8.5 15 6 19.5 6.5c-.5 3.8-3.2 5.7-7.5 5z" fill="currentColor" fill-opacity="0.18" />
			<path d="M12 8.5C12 5.8 9 3.8 4.5 4.2c.5 3.5 3.2 5.2 7.5 4.3z" fill="currentColor" fill-opacity="0.18" />
		</svg>
	</div>

	{#if !collapsed}
		<span
			class="text-[19px] font-bold tracking-tight leading-none {light
				? 'text-white'
				: 'text-[#1F2924]'}"
		>
			AgriCloud
		</span>
	{/if}
</div>
