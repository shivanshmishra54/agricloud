<script>
	import { onMount, tick } from 'svelte';
	import { agriStore } from '$lib/stores/agricloud.js';

	let isOpen = false;
	let loading = false;
	let configured = true;
	let inputText = '';
	let chatScrollEl;

	let messages = [
		{
			role: 'model',
			text: 'Namaste! Main SehyoG AI hoon. Mujhe aapke live ESP32 sensors (SOIL_01, SOIL_02, DHT22), Sugarcane AI/ML model metrics, aur pump control ka poora access hai. Aap mujhse readings pooch sakte hain ya motor ON/OFF / Auto Mode karwa sakte hain.'
		}
	];

	const quickPrompts = [
		'Live sensor & AI model status batao',
		'Motor ON kar do',
		'Motor OFF kar do',
		'Auto Mode chalu karo'
	];

	onMount(async () => {
		try {
			const res = await fetch('/api/chat');
			if (res.ok) {
				const data = await res.json();
				configured = Boolean(data.configured);
			}
		} catch {
			// Ignore status check error on mount
		}
	});

	async function scrollToBottom() {
		await tick();
		if (chatScrollEl) {
			chatScrollEl.scrollTop = chatScrollEl.scrollHeight;
		}
	}

	async function toggleOpen() {
		isOpen = !isOpen;
		if (isOpen) {
			await scrollToBottom();
		}
	}

	function clearChat() {
		messages = [
			{
				role: 'model',
				text: 'Chat cleared! Live telemetry, ML forecasts, ya motor control ke baare mein poochiye.'
			}
		];
	}

	async function sendMessage(preset = null) {
		const text = (typeof preset === 'string' ? preset : inputText).trim();
		if (!text || loading) return;

		if (typeof preset !== 'string') inputText = '';
		const priorHistory = messages.slice(-10).map((m) => ({ role: m.role, text: m.text }));
		messages = [...messages, { role: 'user', text }];
		loading = true;
		await scrollToBottom();

		try {
			const res = await fetch('/api/chat', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ message: text, history: priorHistory })
			});
			const data = await res.json();
			if (!res.ok || !data.ok) {
				if (data.configured === false) configured = false;
				messages = [
					...messages,
					{
						role: 'model',
						text:
							data.error ||
							'SehyoG AI abhi unavailable hai. Check karein ki GEMINI_API_KEY server par set hai.',
						isError: true
					}
				];
			} else {
				configured = true;
				messages = [
					...messages,
					{
						role: 'model',
						text: data.reply,
						actionExecuted: data.actionExecuted || null
					}
				];
				if (data.actionExecuted) {
					await agriStore.refresh(60, true);
				}
			}
		} catch (err) {
			messages = [
				...messages,
				{
					role: 'model',
					text: `Network error: ${err.message || 'Could not reach SehyoG AI.'}`,
					isError: true
				}
			];
		} finally {
			loading = false;
			await scrollToBottom();
		}
	}
</script>

<div class="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-50 flex flex-col items-end">
	{#if isOpen}
		<div
			class="mb-2.5 w-[calc(100vw-2rem)] sm:w-[390px] h-[72vh] max-h-[540px] flex flex-col rounded-2xl border border-[#C3DBC9] bg-white shadow-2xl overflow-hidden"
			role="dialog"
			aria-label="SehyoG AI Assistant"
		>
			<!-- Header -->
			<div class="px-4 py-3 bg-[#1B4332] text-white flex items-center justify-between gap-2 shrink-0">
				<div class="flex items-center gap-2.5 min-w-0">
					<div class="w-8 h-8 rounded-xl bg-[#2D6A4F] border border-[#52B788]/40 flex items-center justify-center shrink-0">
						<svg class="w-4 h-4 text-[#D8F3DC]" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
						</svg>
					</div>
					<div class="min-w-0">
						<div class="text-sm font-bold leading-tight truncate">SehyoG AI</div>
						<div class="text-[11px] text-[#B7E4C7] truncate">
							Live Telemetry, ML Model &amp; Pump Control
						</div>
					</div>
				</div>
				<div class="flex items-center gap-1 shrink-0">
					<button
						type="button"
						on:click={clearChat}
						class="px-2 py-1 rounded-lg text-[11px] font-medium text-[#D8F3DC] hover:bg-white/10 transition-colors"
						title="Clear conversation"
					>
						Clear
					</button>
					<button
						type="button"
						on:click={toggleOpen}
						aria-label="Minimize SehyoG AI"
						class="p-1.5 rounded-lg text-[#D8F3DC] hover:bg-white/10 transition-colors"
					>
						<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
						</svg>
					</button>
				</div>
			</div>

			{#if !configured}
				<div class="px-3.5 py-2 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-900">
					<strong>Setup Needed:</strong> Add <code class="font-mono bg-white px-1 rounded">GEMINI_API_KEY</code> in <code class="font-mono">.env</code> / Vercel to activate SehyoG AI.
				</div>
			{/if}

			<!-- Quick Prompts -->
			<div class="px-3 py-2 bg-[#F3EFE6] border-b border-[#D8E2DC] flex items-center gap-1.5 overflow-x-auto shrink-0">
				{#each quickPrompts as qp}
					<button
						type="button"
						disabled={loading}
						on:click={() => sendMessage(qp)}
						class="px-2.5 py-1 rounded-full text-[11px] font-medium bg-white border border-[#D8E2DC] text-[#1B4332] hover:bg-[#E8F3EC] whitespace-nowrap transition-colors disabled:opacity-50"
					>
						{qp}
					</button>
				{/each}
			</div>

			<!-- Messages -->
			<div bind:this={chatScrollEl} class="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-[#FAF8F3]">
				{#each messages as msg}
					<div class="flex {msg.role === 'user' ? 'justify-end' : 'justify-start'}">
						<div
							class="max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words {msg.role === 'user'
								? 'bg-[#1B4332] text-white rounded-br-sm'
								: msg.isError
									? 'bg-red-50 text-red-800 border border-red-200 rounded-bl-sm'
									: 'bg-white text-[#1F2924] border border-[#D8E2DC] shadow-sm rounded-bl-sm'}"
						>
							{msg.text}
							{#if msg.actionExecuted}
								<div class="mt-2 pt-1.5 border-t border-[#E4EAE3] text-[10px] font-semibold {msg.actionExecuted.result?.ok ? 'text-[#2D6A4F]' : 'text-amber-800'}">
									{#if msg.actionExecuted.result?.ok}
										Action Executed: {msg.actionExecuted.result.pumpControlMode} (Motor -&gt; {msg.actionExecuted.result.recommendedPumpState})
									{:else}
										Action Blocked: {msg.actionExecuted.result?.blockedBySafetyLock ? 'Settings Safety Lock Active' : 'Failed'}
									{/if}
								</div>
							{/if}
						</div>
					</div>
				{/each}

				{#if loading}
					<div class="flex justify-start">
						<div class="bg-white border border-[#D8E2DC] rounded-2xl rounded-bl-sm px-3.5 py-2 text-xs text-[#526058]">
							SehyoG AI soch raha hai...
						</div>
					</div>
				{/if}
			</div>

			<!-- Input -->
			<form on:submit|preventDefault={() => sendMessage()} class="p-2.5 bg-white border-t border-[#D8E2DC] flex items-center gap-2 shrink-0">
				<input
					type="text"
					bind:value={inputText}
					placeholder="SehyoG AI se poochiye (e.g. Motor ON karo)..."
					maxlength="2000"
					disabled={loading}
					class="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-[#D8E2DC] bg-[#FAF8F3] text-[#1F2924] focus:outline-none focus:border-[#2D6A4F]"
				/>
				<button
					type="submit"
					disabled={loading || !inputText.trim()}
					class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#2D6A4F] text-white hover:bg-[#1B4332] disabled:opacity-45 transition-colors shrink-0"
				>
					Send
				</button>
			</form>
		</div>
	{/if}

	<!-- Permanent Floating Launcher Button -->
	<button
		type="button"
		on:click={toggleOpen}
		aria-label="Open SehyoG AI Chatbot"
		class="min-h-[46px] px-4 py-2.5 rounded-full bg-[#1B4332] text-white border border-[#52B788]/50 shadow-xl hover:bg-[#2D6A4F] active:scale-[0.98] transition-all flex items-center gap-2.5"
	>
		<span class="relative flex h-2.5 w-2.5 shrink-0">
			<span class="animate-ping absolute inline-flex h-full w-full rounded-full {configured ? 'bg-[#74C69D]' : 'bg-amber-300'} opacity-75"></span>
			<span class="relative inline-flex rounded-full h-2.5 w-2.5 {configured ? 'bg-[#52B788]' : 'bg-amber-400'}"></span>
		</span>
		<span class="text-xs sm:text-sm font-bold tracking-tight">SehyoG AI</span>
		{#if isOpen}
			<svg class="w-4 h-4 text-[#D8F3DC]" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
			</svg>
		{:else}
			<svg class="w-4 h-4 text-[#D8F3DC]" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
			</svg>
		{/if}
	</button>
</div>
