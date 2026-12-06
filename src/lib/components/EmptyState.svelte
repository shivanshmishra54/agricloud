<script>
	export let title = 'No data available';
	export let description = '';
</script>

<div class="rounded-2xl border border-dashed border-[#B7C9BF] bg-[#F3EFE6]/60 px-6 py-10 text-center">
	<div class="mx-auto w-11 h-11 rounded-xl bg-[#E8F3EC] text-[#1B4332] border border-[#C3DBC9] flex items-center justify-center mb-3">
		<svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			<path d="M12 20V5" />
			<path d="M12 11c0-2.5 2.5-4.5 6-4-.5 3-2.8 4.5-6 4z" />
			<path d="M12 8.5c0-2.5-2.5-4.5-6-4 .5 3 2.8 4.5 6 4z" />
		</svg>
	</div>
	<p class="text-sm font-semibold text-[#1F2924]">{title}</p>
	{#if description}
		<p class="text-xs text-[#526058] mt-1 max-w-md mx-auto leading-relaxed">{description}</p>
	{/if}
	<div class="mt-4">
		<slot />
	</div>
</div>
