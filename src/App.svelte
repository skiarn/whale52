<script lang="ts">
  import { onDestroy } from 'svelte'
  import whaleIcon from './assets/whale.svg'
  import { HARMONIC_FREQUENCIES, MELODIES, WhaleSynth, type Melody } from './lib/audio/whaleSynth'

  const synth = new WhaleSynth()

  let selectedId = MELODIES[0].id
  let selectedMelody: Melody = MELODIES[0]
  let volume = 0.72
  let ambience = 0.22
  let wetness = 0.4
  let isPlaying = false
  let activeNote = -1
  let hasAudioContext = false
  let playbackNotice = 'Press Play to initialize audio. Browser audio starts only after interaction.'

  let cancelPlayback = new AbortController()

  const findings = [
    'The 52-hertz whale has been tracked acoustically in the North Pacific since the late 1980s, mostly via SOSUS-era hydrophone datasets.',
    'Its calls are much higher than typical blue whale (10-39 Hz) and fin whale (~20 Hz) calls.',
    'Researchers tracked a consistent seasonal path across years, and analyses suggest the source can mature and shift slightly in pitch over time.',
    'The species is still unconfirmed. Hypotheses include a blue-fin hybrid or an anatomical variation, but no direct visual confirmation exists.',
    'The "loneliest whale" framing is popular but uncertain: later detections indicate there may be more than one 52 Hz caller.',
  ]

  function updateSelectedMelody(id: string) {
    selectedId = id
    selectedMelody = MELODIES.find((melody) => melody.id === id) ?? MELODIES[0]
    activeNote = -1
  }

  function updateMix() {
    synth.setMix({ volume, ambience, wetness })
  }

  async function startPlayback() {
    if (isPlaying) {
      return
    }

    isPlaying = true
    playbackNotice = `Performing ${selectedMelody.name}...`

    cancelPlayback = new AbortController()

    try {
      await synth.init()
      hasAudioContext = true
      updateMix()

      await synth.playMelody(
        selectedMelody.notes,
        cancelPlayback.signal,
        (index) => {
          activeNote = index
        },
      )

      if (!cancelPlayback.signal.aborted) {
        playbackNotice = `${selectedMelody.name} completed. Try another pattern or tune the mix.`
      }
    } catch (error) {
      playbackNotice = 'Audio could not start. Check browser permissions and try again.'
      console.error(error)
    } finally {
      isPlaying = false
      activeNote = -1
    }
  }

  function stopPlayback() {
    cancelPlayback.abort()
    synth.stop()
    isPlaying = false
    activeNote = -1
    playbackNotice = 'Playback stopped.'
  }

  onDestroy(() => {
    cancelPlayback.abort()
    synth.dispose().catch((error) => {
      console.error(error)
    })
  })
</script>

<div class="scene-glow" aria-hidden="true"></div>
<main>
  <header class="hero">
    <div class="hero-top">
      <img class="whale-icon" src={whaleIcon} alt="Whale icon" />
      <p class="eyebrow">52 HZ WHALE LAB</p>
    </div>
    <h1>Compose with the loneliest call in the Pacific.</h1>
    <p class="lede">
      A Svelte soundscape instrument built around <strong>52 Hz</strong> and its harmonic ladder.
      Pick a melody, shape the ocean, and hear whale-like calls evolve with realistic glides.
    </p>
  </header>

  <section class="grid">
    <article class="panel player">
      <h2>Melody Player</h2>
      <p>{selectedMelody.mood}</p>

      <div class="melody-list" role="listbox" aria-label="Available melodies">
        {#each MELODIES as melody}
          <button
            class:selected={melody.id === selectedId}
            on:click={() => updateSelectedMelody(melody.id)}
            disabled={isPlaying}
          >
            <span>{melody.name}</span>
            <small>{melody.mood}</small>
          </button>
        {/each}
      </div>

      <div class="transport">
        <button class="play" on:click={startPlayback} disabled={isPlaying}>
          {isPlaying ? 'Playing...' : 'Play Melody'}
        </button>
        <button class="stop" on:click={stopPlayback} disabled={!isPlaying}>Stop</button>
      </div>

      <p class="notice">{playbackNotice}</p>
    </article>

    <article class="panel controls">
      <h2>Acoustic Mix</h2>
      <p>Dial realism by balancing direct tone, ocean noise, and reverb.</p>

      <label>
        <span>Master Volume</span>
        <input type="range" min="0.05" max="1" step="0.01" bind:value={volume} on:input={updateMix} />
      </label>

      <label>
        <span>Ocean Ambience</span>
        <input type="range" min="0" max="1" step="0.01" bind:value={ambience} on:input={updateMix} />
      </label>

      <label>
        <span>Reverb Depth</span>
        <input type="range" min="0" max="0.95" step="0.01" bind:value={wetness} on:input={updateMix} />
      </label>

      <div class="meters" aria-live="polite">
        <p><strong>Context:</strong> {hasAudioContext ? 'Ready' : 'Not initialized'}</p>
        <p><strong>Current note:</strong> {activeNote >= 0 ? `Step ${activeNote + 1}` : 'Idle'}</p>
      </div>
    </article>
  </section>

  <section class="panel harmonics">
    <h2>52 Hz Harmonic Ladder</h2>
    <div class="chips">
      {#each HARMONIC_FREQUENCIES as entry}
        <span>H{entry.harmonic}: {entry.frequency.toFixed(0)} Hz</span>
      {/each}
    </div>
  </section>

  <section class="panel research">
    <h2>Research Notes for Your App Narrative</h2>
    <ul>
      {#each findings as note}
        <li>{note}</li>
      {/each}
    </ul>
    <p class="source-note">
      Based on publicly available summaries and publications, including WHOI-associated records and
      the 2004 Deep-Sea Research tracking paper metadata.
    </p>
  </section>
</main>
