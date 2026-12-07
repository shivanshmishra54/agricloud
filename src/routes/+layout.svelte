<script>
	import '../app.css';
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { agriStore } from '$lib/stores/agricloud.js';
	import SugarcaneLogo from '$lib/components/SugarcaneLogo.svelte';
	import BotanicalAccent from '$lib/components/BotanicalAccent.svelte';
	import SehyoGChat from '$lib/components/SehyoGChat.svelte';

	let sidebarCollapsed = false;
	let mobileDrawerOpen = false;
	let switchingMode = false;
	let generatingMock = false;

	const navItems = [
		{ href: '/', label: 'Overview', icon: 'overview' },
		{ href: '/soil', label: 'Soil Monitoring', icon: 'soil' },
		{ href: '/environment', label: 'Environment', icon: 'environment' },
		{ href: '/advisory', label: 'AI Advisory', icon: 'advisory' },
		{ href: '/settings', label: 'Settings', icon: 'settings' }
	];

	const pageTitles = {
		'/': 'Overview',
		'/soil': 'Soil Monitoring',
		'/environment': 'Environmental Monitoring',
		'/advisory': 'Sugarcane AI Advisory',
		'/settings': 'Settings & Calibration'
	};

	$: currentPath = $page.url.pathname;
	$: currentTitle = pageTitles[currentPath] || 'AgriCloud';
	$: isMock = $agriStore.mode === 'MOCK';
	$: primaryDevice = ($agriStore.devices || [])[0] || null;
	$: espStatus = primaryDevice?.connectivity?.status || 'OFFLINE';

	onMount(() => {
		agriStore.refresh(60, false);
		const timer = setInterval(() => {
			agriStore.refresh(60, true);
		}, 5000);
		return () => clearInterval(timer);
	});

	async function handleModeToggle() {
		if (switchingMode) return;
		switchingMode = true;
		try {
			await agriStore.switchMode(isMock ? 'LIVE' : 'MOCK');
		} catch (err) {
			console.error(err);
		} finally {
			switchingMode = false;
		}
	}

	async function handleMockStep() {
		if (generatingMock || !isMock) return;
		generatingMock = true;
		try {
			await agriStore.sendMockTick();
		} catch (err) {
			console.error(err);
		} finally {
			generatingMock = false;
		}
	}
</script>

<div class="min-h-screen flex bg-[#FAF8F3] text-[#1F2924]">
	<!-- Desktop Collapsible Sticky Sidebar -->
	<aside
		class="hidden lg:flex flex-col shrink-0 sticky top-0 h-screen bg-white border-r border-[#D8E2DC] overflow-hidden transition-all duration-300 ease-out {sidebarCollapsed
			? 'w-20'
			: 'w-64'}"
	>
		<!-- Subtle sugarcane botanical line art at bottom of sidebar -->
		<BotanicalAccent
			variant="stalks"
			className="absolute -bottom-2 -right-4 w-44 h-36 text-[#2D6A4F] opacity-[0.08]"
		/>

		<!-- Brand + Collapse Toggle -->
		<div class="h-16 px-4 shrink-0 flex items-center justify-between border-b border-[#E4EAE3] relative z-10">
			<a href="/" class="flex items-center focus:outline-none">
				<SugarcaneLogo collapsed={sidebarCollapsed} />
			</a>
			<button
				type="button"
				on:click={() => (sidebarCollapsed = !sidebarCollapsed)}
				class="p-1.5 rounded-lg text-[#526058] hover:text-[#1B4332] hover:bg-[#F2F7F4] transition-colors"
				aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
				title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
			>
				<svg
					class="w-4 h-4 transition-transform duration-300 {sidebarCollapsed ? 'rotate-180' : ''}"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					viewBox="0 0 24 24"
				>
					<path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
				</svg>
			</button>
		</div>

		<!-- Primary Navigation -->
		<nav class="flex-1 overflow-y-auto p-3 space-y-1.5 relative z-10" aria-label="Primary Navigation">
			{#each navItems as item}
				{@const active = currentPath === item.href}
				<a
					href={item.href}
					title={sidebarCollapsed ? item.label : ''}
					class="group flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 {active
						? 'bg-[#1B4332] text-[#FAF8F3] shadow-sm'
						: 'text-[#526058] hover:bg-[#F2F7F4] hover:text-[#1B4332]'}"
				>
					<span
						class="shrink-0 transition-transform duration-200 group-hover:scale-105 {active
							? 'text-[#74C69D]'
							: 'text-[#2D6A4F]'}"
					>
						{#if item.icon === 'overview'}
							<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" d="M4 5a1 1 0 011-1h5a1 1 0 011 1v5a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM13 5a1 1 0 011-1h5a1 1 0 011 1v3a1 1 0 01-1 1h-5a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h5a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4zM13 13a1 1 0 011-1h5a1 1 0 011 1v6a1 1 0 01-1 1h-5a1 1 0 01-1-1v-6z" />
							</svg>
						{:else if item.icon === 'soil'}
							<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" d="M12 3v12m0 0l-3.5-3.5M12 15l3.5-3.5M5 19h14" />
							</svg>
						{:else if item.icon === 'environment'}
							<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" d="M14 14.76V5a2 2 0 10-4 0v9.76a4 4 0 104 0z" />
							</svg>
						{:else if item.icon === 'settings'}
							<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
								<path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
							</svg>
						{:else}
							<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" d="M9.75 3.104v5.714a2.25 2.25 0 01-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 014.5 0m0 0v5.714a2.25 2.25 0 00.659 1.591L19 14.5M14.25 3.104c.251.023.501.05.75.082M5 14.5l-.94 3.76A1.5 1.5 0 005.515 20h12.97a1.5 1.5 0 001.455-1.74L19 14.5m-14 0h14" />
							</svg>
						{/if}
					</span>
					{#if !sidebarCollapsed}
						<span class="truncate">{item.label}</span>
					{/if}
				</a>
			{/each}
		</nav>

		<!-- Bottom Hardware Scope Status -->
		{#if !sidebarCollapsed}
			<div class="p-3.5 m-3 rounded-xl bg-[#F3EFE6] border border-[#D8E2DC] relative z-10 text-xs">
				<div class="flex items-center justify-between font-semibold text-[#1F2924]">
					<span>Sugarcane Plot Rig</span>
					<span class="w-2 h-2 rounded-full {espStatus === 'ONLINE'
						? 'bg-[#52B788]'
						: espStatus === 'MOCK_SIMULATED'
							? 'bg-amber-500'
							: 'bg-red-500'}"></span>
				</div>
				<p class="text-[11px] text-[#526058] mt-1">
					ESP32 • 2 Soil (SOIL_01/02) • DHT22
				</p>
			</div>
		{/if}
	</aside>

	<!-- Mobile Slide-Out Drawer -->
	{#if mobileDrawerOpen}
		<div class="fixed inset-0 z-50 lg:hidden flex">
			<button
				type="button"
				class="fixed inset-0 bg-[#143628]/40 backdrop-blur-[1px]"
				on:click={() => (mobileDrawerOpen = false)}
				aria-label="Close navigation drawer"
			></button>
			<aside class="relative w-72 max-w-[85vw] bg-white h-full shadow-xl border-r border-[#D8E2DC] flex flex-col z-10">
				<div class="h-16 px-4 flex items-center justify-between border-b border-[#E4EAE3]">
					<a href="/" on:click={() => (mobileDrawerOpen = false)}>
						<SugarcaneLogo />
					</a>
					<button
						type="button"
						on:click={() => (mobileDrawerOpen = false)}
						class="p-2 rounded-lg text-[#526058] hover:bg-[#F2F7F4]"
						aria-label="Close menu"
					>
						<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
						</svg>
					</button>
				</div>
				<nav class="p-3 space-y-1.5 flex-1">
					{#each navItems as item}
						{@const active = currentPath === item.href}
						<a
							href={item.href}
							on:click={() => (mobileDrawerOpen = false)}
							class="flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium transition-colors {active
								? 'bg-[#1B4332] text-[#FAF8F3]'
								: 'text-[#526058] hover:bg-[#F2F7F4] hover:text-[#1B4332]'}"
						>
							<span>{item.label}</span>
						</a>
					{/each}
				</nav>
			</aside>
		</div>
	{/if}

	<!-- Main Workspace Column -->
	<div class="flex-1 min-w-0 flex flex-col">
		<!-- Clean Top Navigation Bar -->
		<header class="sticky top-0 z-30 h-16 bg-[#FAF8F3]/95 backdrop-blur border-b border-[#D8E2DC] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
			<div class="flex items-center gap-3 min-w-0">
				<button
					type="button"
					on:click={() => (mobileDrawerOpen = true)}
					class="lg:hidden p-2 -ml-2 rounded-lg text-[#1F2924] hover:bg-[#F3EFE6] transition-colors"
					aria-label="Open navigation menu"
				>
					<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16" />
					</svg>
				</button>

				<div class="lg:hidden">
					<SugarcaneLogo collapsed={true} />
				</div>

				<div class="text-base sm:text-lg font-bold text-[#1F2924] truncate">{currentTitle}</div>
			</div>

			<!-- Right Status & Functional Controls Only -->
			<div class="flex items-center gap-2 shrink-0">
				<!-- Device Connectivity Status -->
				<span
					class="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border {espStatus === 'ONLINE'
						? 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'
						: espStatus === 'MOCK_SIMULATED'
							? 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]'
							: 'bg-red-50 text-red-800 border-red-200'}"
				>
					<span
						class="w-1.5 h-1.5 rounded-full {espStatus === 'ONLINE'
							? 'bg-[#52B788]'
							: espStatus === 'MOCK_SIMULATED'
								? 'bg-amber-500'
								: 'bg-red-500'}"
					></span>
					ESP32 {espStatus === 'MOCK_SIMULATED' ? 'SIMULATED' : espStatus}
				</span>

				<!-- LIVE / DEMO Status Indicator -->
				<span
					data-testid="mode-indicator"
					class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border {isMock
						? 'bg-amber-50 text-amber-900 border-amber-300'
						: 'bg-[#1B4332] text-[#FAF8F3] border-[#1B4332]'}"
				>
					<span class="w-1.5 h-1.5 rounded-full {isMock ? 'bg-amber-500' : 'bg-[#74C69D]'}"></span>
					{isMock ? 'DEMO MODE' : 'LIVE'}
				</span>

				{#if isMock}
					<button
						type="button"
						on:click={handleMockStep}
						disabled={generatingMock}
						class="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#2D6A4F] text-white hover:bg-[#1B4332] disabled:opacity-60 transition-all duration-200 active:scale-[0.98]"
					>
						{generatingMock ? 'Sampling...' : '+ Mock Reading'}
					</button>
				{/if}

				{#if $agriStore.modeSwitchAllowed}
					<button
						type="button"
						on:click={handleModeToggle}
						disabled={switchingMode}
						class="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[#D8E2DC] bg-white text-[#1F2924] hover:bg-[#F3EFE6] disabled:opacity-60 transition-colors"
					>
						{switchingMode ? 'Switching...' : isMock ? 'Go LIVE' : 'Use DEMO'}
					</button>
				{/if}
			</div>
		</header>

		<!-- Mode Clarity Banner -->
		{#if isMock}
			<div class="bg-[#FBF3E4] border-b border-[#EAD5AE] px-4 sm:px-6 lg:px-8 py-1.5 text-xs text-[#7C4A0B] flex items-center justify-between gap-2">
				<span>
					<strong>DEMO MODE:</strong> Displaying synthetic telemetry tagged as <code class="px-1 py-0.5 rounded bg-white/80 font-mono text-[11px]">MOCK</code> for testing. Real hardware is not active in this mode.
				</span>
				<button
					type="button"
					on:click={handleMockStep}
					disabled={generatingMock}
					class="md:hidden font-semibold underline shrink-0"
				>
					{generatingMock ? 'Sampling...' : '+ Mock Reading'}
				</button>
			</div>
		{:else if !$agriStore.latestReading && !$agriStore.loading}
			<div class="bg-[#F3EFE6] border-b border-[#D8E2DC] px-4 sm:px-6 lg:px-8 py-1.5 text-xs text-[#526058]">
				<strong>LIVE MODE:</strong> Waiting for real ESP32 telemetry on <code class="px-1 py-0.5 rounded bg-white font-mono text-[11px]">POST /api/telemetry</code>. Missing hardware readings are never replaced with sample values.
			</div>
		{/if}

		<!-- Page Body -->
		<main class="flex-1 px-4 sm:px-6 lg:px-8 py-6">
			<div class="max-w-7xl mx-auto">
				{#if $agriStore.error}
					<div class="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-between gap-3">
						<span><strong>Connection Notice:</strong> {$agriStore.error}</span>
						<button
							type="button"
							on:click={() => agriStore.refresh(60, false)}
							class="px-3 py-1 rounded-lg bg-red-700 text-white font-semibold hover:bg-red-800 transition-colors"
						>
							Retry
						</button>
					</div>
				{/if}

				{#key currentPath}
					<div class="animate-page-enter">
						<slot />
					</div>
				{/key}
			</div>
		</main>
	</div>
	<SehyoGChat />
</div>
