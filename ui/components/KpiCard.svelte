<script>
	export let label = '';
	export let subtext = '';
	export let stagger = 0;
	export let accent = 'forest';

	const accentStyles = {
		forest: 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]',
		leaf: 'bg-[#EDF7F1] text-[#2D6A4F] border-[#C3DBC9]',
		warm: 'bg-[#FBF3E4] text-[#9A5B13] border-[#EAD5AE]',
		sky: 'bg-[#EAF3F8] text-[#1D5B79] border-[#C6DFEC]',
		neutral: 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]'
	};
</script>

<div
	style="--stagger: {stagger};"
	class="cane-surface cane-card-hover animate-card-enter rounded-2xl p-5 flex flex-col justify-between gap-3"
>
	<div class="flex items-start justify-between gap-2.5">
		<div class="flex items-center gap-2.5 min-w-0">
			<div class="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 {accentStyles[accent] || accentStyles.forest}">
				<slot name="icon" />
			</div>
			<p class="text-xs font-semibold uppercase tracking-wider text-[#526058] leading-snug">{label}</p>
		</div>
		<div class="shrink-0">
			<slot name="badge" />
		</div>
	</div>

	<div class="flex items-baseline gap-1.5">
		<div class="text-2xl sm:text-[28px] font-bold tracking-tight text-[#1F2924] leading-tight">
			<slot name="value" />
		</div>
	</div>

	{#if subtext}
		<p class="text-xs text-[#526058] leading-relaxed">{subtext}</p>
	{/if}
</div>
