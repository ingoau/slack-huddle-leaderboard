<script lang="ts">
	let {
		username,
		pfp,
		place,
		time // in seconds
	}: {
		username: string;
		pfp: string;
		place: number;
		time: number;
	} = $props();
</script>

<div
	class="flex flex-row items-center gap-2 rounded-lg border border-ctp-surface1 bg-ctp-surface0 p-2 px-4 text-xl drop-shadow-xl first:rounded-t-2xl last:rounded-b-2xl"
>
	{place}.
	<img src={pfp} alt="" class="size-12 rounded-lg border border-ctp-surface1" />
	<p>{username}</p>
	<div class="grow"></div>
	<p>{time} seconds</p>
</div>
