<script lang="ts">
	let {
		username,
		pfp
	}: {
		username: string;
		pfp: string;
	} = $props();
</script>

<div class="flex flex-row gap-2 rounded-lg border border-ctp-surface1 bg-ctp-surface0 p-2">
	<img src={pfp} alt="" class="size-12 rounded-lg border border-ctp-surface1" />
	<p>{username}</p>
</div>
