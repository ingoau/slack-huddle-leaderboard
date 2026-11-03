<script>
	import User from '../components/User.svelte';
</script>

<div class="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-2 p-2">
	<div
		class="flex min-h-40 items-center justify-center rounded-2xl border border-ctp-surface1 bg-ctp-surface0 text-center"
	>
		<h1 class="text-4xl">Hack Club Huddle Leaderboard</h1>
	</div>
	<div class="flex flex-col gap-2">
		<User pfp="" username="Kevin" place={1} time={1} />
		<User pfp="" username="Kevin" place={1} time={1} />
	</div>
	<div class="grow"></div>
	<div class="text-center">
		<a href="https://github.com/ingoau/slack-huddle-leaderboard" class="text-ctp-mauve underline">
			Source code
		</a>
	</div>
</div>
