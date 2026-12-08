<script>
	import { onMount, onDestroy, tick } from 'svelte';
	import { agriStore } from '$ui/stores/agricloud.js';
	import { language, t } from '$ui/stores/preferences.js';

	const SPEECH_LOCALES = {
		en: 'en-IN',
		hi: 'hi-IN',
		mr: 'mr-IN',
		pa: 'pa-IN',
		gu: 'gu-IN'
	};

	let isOpen = false;
	let loading = false;
	let configured = true;
	let inputText = '';
	let chatScrollEl;
	let userEditedMessages = false;

	let voiceSupported = false;
	let ttsSupported = false;
	let isListening = false;
	let autoSpeak = false;
	let speakingMsgIndex = -1;
	let voiceError = '';
	let activeRecognition = null;

	$: defaultWelcome = $t('chat.welcome');
	let messages = [];
	$: if (!userEditedMessages) {
		messages = [{ role: 'model', text: defaultWelcome }];
	}

	$: quickPrompts = [$t('chat.q1'), $t('chat.q2'), $t('chat.q3'), $t('chat.q4')];
	$: speechLang = SPEECH_LOCALES[$language] || 'en-IN';

	onMount(async () => {
		if (typeof window !== 'undefined') {
			voiceSupported = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
			ttsSupported = 'speechSynthesis' in window;
		}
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

	onDestroy(() => {
		stopListening();
		stopSpeaking();
	});

	async function scrollToBottom() {
		await tick();
		if (chatScrollEl) {
			chatScrollEl.scrollTop = chatScrollEl.scrollHeight;
		}
	}

	async function toggleOpen() {
		isOpen = !isOpen;
		if (!isOpen) {
			stopListening();
			stopSpeaking();
		} else {
			await scrollToBottom();
		}
	}

	function stopSpeaking() {
		if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
			window.speechSynthesis.cancel();
		}
		speakingMsgIndex = -1;
	}

	function cleanSpeechText(raw) {
		return String(raw || '')
			.replace(/[*_`#>-]+/g, ' ')
			.replace(/\s+/g, ' ')
			.trim();
	}

	function speakMessage(text, msgIdx = -1) {
		if (!ttsSupported || typeof window === 'undefined') return;
		if (msgIdx !== -1 && speakingMsgIndex === msgIdx) {
			stopSpeaking();
			return;
		}
		stopSpeaking();
		const cleaned = cleanSpeechText(text);
		if (!cleaned) return;

		const utter = new SpeechSynthesisUtterance(cleaned);
		utter.lang = speechLang;
		utter.rate = 0.98;
		const voices = window.speechSynthesis.getVoices() || [];
		const matched =
			voices.find((v) => v.lang?.toLowerCase() === speechLang.toLowerCase()) ||
			voices.find((v) => v.lang?.toLowerCase().startsWith($language));
		if (matched) utter.voice = matched;

		speakingMsgIndex = msgIdx;
		utter.onend = () => {
			if (speakingMsgIndex === msgIdx) speakingMsgIndex = -1;
		};
		utter.onerror = () => {
			if (speakingMsgIndex === msgIdx) speakingMsgIndex = -1;
		};
		window.speechSynthesis.speak(utter);
	}

	function stopListening() {
		if (activeRecognition) {
			try {
				activeRecognition.stop();
			} catch {
				// Ignore stop race
			}
			activeRecognition = null;
		}
		isListening = false;
	}

	function toggleListening() {
		voiceError = '';
		if (isListening) {
			stopListening();
			return;
		}
		if (typeof window === 'undefined') return;
		const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
		if (!SpeechRec) {
			voiceError = $t('chat.micUnsupported');
			return;
		}

		stopSpeaking();
		const rec = new SpeechRec();
		rec.lang = speechLang;
		rec.interimResults = true;
		rec.maxAlternatives = 1;
		activeRecognition = rec;
		isListening = true;

		let finalTranscript = '';

		rec.onresult = (event) => {
			let interim = '';
			for (let i = event.resultIndex; i < event.results.length; i++) {
				const tChunk = event.results[i][0]?.transcript || '';
				if (event.results[i].isFinal) {
					finalTranscript += `${tChunk} `;
				} else {
					interim += tChunk;
				}
			}
			const combined = `${finalTranscript}${interim}`.trim();
			if (combined) inputText = combined;
		};

		rec.onerror = (event) => {
			isListening = false;
			activeRecognition = null;
			if (event?.error === 'not-allowed' || event?.error === 'service-not-allowed') {
				voiceError = $t('chat.micDenied');
			}
		};

		rec.onend = () => {
			const spoken = finalTranscript.trim() || inputText.trim();
			isListening = false;
			activeRecognition = null;
			if (spoken && !loading) {
				autoSpeak = true;
				sendMessage(spoken, true);
			}
		};

		try {
			rec.start();
		} catch {
			isListening = false;
			activeRecognition = null;
		}
	}

	function clearChat() {
		stopListening();
		stopSpeaking();
		voiceError = '';
		userEditedMessages = false;
		messages = [{ role: 'model', text: defaultWelcome }];
	}

	async function sendMessage(preset = null, triggeredByVoice = false) {
		const text = (typeof preset === 'string' ? preset : inputText).trim();
		if (!text || loading) return;

		voiceError = '';
		stopSpeaking();
		userEditedMessages = true;
		inputText = '';
		const priorHistory = messages.slice(-10).map((m) => ({ role: m.role, text: m.text }));
		messages = [...messages, { role: 'user', text }];
		loading = true;
		await scrollToBottom();

		try {
			const res = await fetch('/api/chat', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ message: text, history: priorHistory, preferredLanguage: $language })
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
				const nextIdx = messages.length;
				messages = [
					...messages,
					{
						role: 'model',
						text: data.reply,
						actionExecuted: data.actionExecuted || null
					}
				];
				if ((autoSpeak || triggeredByVoice) && data.reply) {
					speakMessage(data.reply, nextIdx);
				}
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
							{$t('chat.subtitle')}
						</div>
					</div>
				</div>
				<div class="flex items-center gap-1 shrink-0">
					{#if ttsSupported}
						<button
							type="button"
							on:click={() => {
								autoSpeak = !autoSpeak;
								if (!autoSpeak) stopSpeaking();
							}}
							aria-label={autoSpeak ? $t('chat.voiceOn') : $t('chat.voiceOff')}
							title={autoSpeak ? $t('chat.voiceOn') : $t('chat.voiceOff')}
							class="p-1.5 rounded-lg transition-colors {autoSpeak ? 'bg-[#52B788] text-[#143628]' : 'text-[#D8F3DC] hover:bg-white/10'}"
						>
							{#if autoSpeak}
								<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
									<path stroke-linecap="round" stroke-linejoin="round" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M11 5L6 9H2v6h4l5 4V5z" />
								</svg>
							{:else}
								<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
									<path stroke-linecap="round" stroke-linejoin="round" d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
									<path stroke-linecap="round" stroke-linejoin="round" d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
								</svg>
							{/if}
						</button>
					{/if}
					<button
						type="button"
						on:click={clearChat}
						class="px-2 py-1 rounded-lg text-[11px] font-medium text-[#D8F3DC] hover:bg-white/10 transition-colors"
						title="Clear conversation"
					>
						{$t('chat.clear')}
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

			{#if voiceError}
				<div class="px-3.5 py-1.5 bg-red-50 border-b border-red-200 text-[11px] text-red-800">
					{voiceError}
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
				{#each messages as msg, idx}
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
							{#if msg.role === 'model' && !msg.isError && ttsSupported}
								<div class="mt-1.5 pt-1 border-t border-[#E4EAE3] flex justify-end">
									<button
										type="button"
										on:click={() => speakMessage(msg.text, idx)}
										class="inline-flex items-center gap-1 text-[10px] font-semibold text-[#2D6A4F] hover:text-[#1B4332] transition-colors"
									>
										<svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
											<path stroke-linecap="round" stroke-linejoin="round" d="M15.536 8.464a5 5 0 010 7.072M11 5L6 9H2v6h4l5 4V5z" />
										</svg>
										{speakingMsgIndex === idx ? $t('chat.stopSpeak') : $t('chat.speakReply')}
									</button>
								</div>
							{/if}
						</div>
					</div>
				{/each}

				{#if loading}
					<div class="flex justify-start">
						<div class="bg-white border border-[#D8E2DC] rounded-2xl rounded-bl-sm px-3.5 py-2 text-xs text-[#526058]">
							{$t('chat.thinking')}
						</div>
					</div>
				{/if}
			</div>

			<!-- Input + Voice Mic -->
			<form on:submit|preventDefault={() => sendMessage()} class="p-2.5 bg-white border-t border-[#D8E2DC] flex items-center gap-1.5 shrink-0">
				{#if voiceSupported}
					<button
						type="button"
						on:click={toggleListening}
						disabled={loading}
						aria-label={isListening ? $t('chat.stopSpeak') : $t('chat.listening')}
						title={isListening ? $t('chat.stopSpeak') : $t('chat.listening')}
						class="p-2 rounded-xl border transition-colors shrink-0 disabled:opacity-45 {isListening
							? 'bg-red-600 text-white border-red-600'
							: 'bg-[#FAF8F3] text-[#1B4332] border-[#D8E2DC] hover:bg-[#E8F3EC]'}"
					>
						{#if isListening}
							<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
								<rect x="7" y="7" width="10" height="10" rx="2" />
							</svg>
						{:else}
							<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z" />
								<path stroke-linecap="round" stroke-linejoin="round" d="M19 10v2a7 7 0 01-14 0v-2M12 19v4M8 23h8" />
							</svg>
						{/if}
					</button>
				{/if}
				<input
					type="text"
					bind:value={inputText}
					placeholder={isListening ? $t('chat.listening') : $t('chat.placeholder')}
					maxlength="2000"
					disabled={loading}
					class="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-[#D8E2DC] bg-[#FAF8F3] text-[#1F2924] focus:outline-none focus:border-[#2D6A4F]"
				/>
				<button
					type="submit"
					disabled={loading || !inputText.trim()}
					class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#2D6A4F] text-white hover:bg-[#1B4332] disabled:opacity-45 transition-colors shrink-0"
				>
					{$t('chat.send')}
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
