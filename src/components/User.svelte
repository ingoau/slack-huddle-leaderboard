<script lang="ts">
	let {
		username,
		pfp
	}: {
		username: string;
		pfp: string;
	} = $props();
</script>

<div
	class="flex flex-row items-center gap-4 rounded-lg border border-ctp-surface1 bg-ctp-surface0 p-2 text-xl"
>
	<img src={pfp} alt="" class="size-12 rounded-lg border border-ctp-surface1" />
	<p>{username}</p>
</div>
