<script setup>
import { ref, computed, nextTick, onMounted, onBeforeUnmount } from 'vue';

const props = defineProps({
    modelValue:  { type: String, default: '' },
    suggestions: { type: Array,  default: () => [] },
    placeholder: { type: String, default: '' },
    maxLength:   { type: [Number, String], default: null },
    maxResults:  { type: Number, default: 8 },
});

const emit = defineEmits(['update:modelValue']);

const open    = ref(false);
const rootEl  = ref(null);
const inputEl = ref(null);

const localValue = computed({
    get: () => props.modelValue,
    set: (v) => emit('update:modelValue', v),
});

// Case and accents are ignored: "jesus" has to find "Jesús".
const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const filteredSuggestions = computed(() => {
    const typed = (localValue.value ?? '').trim();
    const q = fold(typed);
    if (!q) return [];

    // Only an identical spelling is left out. "palabra" still offers "Palabra",
    // which is the duplicate this list exists to prevent.
    const matches = props.suggestions
        .map(s => ({ s, at: fold(s).indexOf(q) }))
        .filter(({ s, at }) => at !== -1 && s !== typed);

    // Names that start with what was typed come first.
    return [...matches.filter(m => m.at === 0), ...matches.filter(m => m.at > 0)]
        .slice(0, props.maxResults)
        .map(m => m.s);
});

function pick(s) {
    localValue.value = s;
    open.value = false;
    // Blurring trims the current value, so wait until that is the picked one:
    // otherwise a trailing space puts back what was typed.
    nextTick(() => inputEl.value?.blur());
}

function onFocus() { open.value = true; }

function onInput(e) {
    localValue.value = e.target.value;
    open.value = true;
}

function onBlur() {
    open.value = false;
    const trimmed = (localValue.value ?? '').trim();
    if (trimmed !== localValue.value) {
        localValue.value = trimmed;
    }
}

function onDocClick(e) {
    if (rootEl.value && !rootEl.value.contains(e.target)) {
        open.value = false;
    }
}

onMounted(() => document.addEventListener('click', onDocClick));
onBeforeUnmount(() => document.removeEventListener('click', onDocClick));
</script>

<template>
    <div ref="rootEl" class="relative">
        <!-- Bound by hand: v-model waits for IME composition to end, and Android's
             predictive keyboard composes every word, so the list would lag. -->
        <input
            ref="inputEl"
            :value="localValue"
            type="text"
            :placeholder="placeholder"
            :maxlength="maxLength || undefined"
            autocomplete="off"
            @focus="onFocus"
            @input="onInput"
            @blur="onBlur"
            class="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />

        <Transition
            enter-active-class="transition duration-150 ease-out"
            enter-from-class="opacity-0 -translate-y-1"
            enter-to-class="opacity-100 translate-y-0"
            leave-active-class="transition duration-100 ease-in"
            leave-from-class="opacity-100 translate-y-0"
            leave-to-class="opacity-0 -translate-y-1"
        >
            <div
                v-if="open && filteredSuggestions.length"
                class="absolute z-30 mt-1 w-full max-h-56 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-lg"
            >
                <button
                    v-for="s in filteredSuggestions"
                    :key="s"
                    type="button"
                    @mousedown.prevent="pick(s)"
                    class="w-full text-left px-3 py-2 text-sm text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition-colors"
                >
                    {{ s }}
                </button>
            </div>
        </Transition>
    </div>
</template>
