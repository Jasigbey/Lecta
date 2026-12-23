import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LogoSpinner } from '../components/common/LogoSpinner';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useQueryClient } from '@tanstack/react-query';
import { Check, FileText, Flame, Heart, RefreshCw, RotateCcw, Sparkles, X } from 'lucide-react-native';
import Reanimated, {
  FadeIn,
  FadeInDown,
  ReduceMotion,
  ZoomIn,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useTheme, softCardStyle, softFill } from '../context/ThemeContext';
import {
  StudyCard,
  StudyMode,
  StudyQuestion,
  StudyStats,
  clampStudyCount,
  generateCards,
  generateLesson,
  heartsFor,
  previewXp,
  recordStudySession,
} from '../lib/study';
import {
  StudyMaterial,
  StudySource,
  fetchStudyMaterials,
  loadFirstUsableSource,
  markMaterialStudied,
  orderForStudy,
  toStudyMaterial,
} from '../lib/study-materials';
import { StudyDocumentPicker } from '../components/study/StudyDocumentPicker';

type Phase = 'loading' | 'error' | 'play' | 'done';

const tap = (style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light) =>
  Haptics.impactAsync(style).catch(() => {});

export default function StudySessionScreen() {
  const params = useLocalSearchParams<{
    mode?: string;
    topic?: string;
    title?: string;
    /** Study this course's uploaded materials. */
    courseId?: string;
    /** How many questions / cards the student asked for. */
    count?: string;
    /** Study one specific document (from the document reader). */
    docId?: string;
    docUrl?: string;
    docName?: string;
  }>();
  const mode: StudyMode = params.mode === 'cards' ? 'cards' : 'lesson';
  const topic = (params.topic || 'General knowledge').toString();
  const courseTitle = params.title ? params.title.toString() : undefined;
  const courseId = params.courseId ? params.courseId.toString() : undefined;
  const count = clampStudyCount(params.count);
  const docUrl = params.docUrl ? params.docUrl.toString() : undefined;
  const docId = params.docId ? params.docId.toString() : undefined;
  const docName = params.docName ? params.docName.toString() : undefined;
  const { colors, isDarkMode } = useTheme();
  const queryClient = useQueryClient();

  const [phase, setPhase] = useState<Phase>('loading');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loadingLine, setLoadingLine] = useState<string | null>(null);

  // Source document
  const [source, setSource] = useState<StudySource | null>(null);
  const [sourceNote, setSourceNote] = useState<string | null>(null);
  const [materialCount, setMaterialCount] = useState(0);
  const [reroll, setReroll] = useState(0);
  const [skipId, setSkipId] = useState<string | undefined>(undefined);
  /** Document picked in this screen's chooser (null = let the app choose; undefined = not used yet). */
  const [pickedDoc, setPickedDoc] = useState<StudyMaterial | null | undefined>(undefined);
  const [pickerOpen, setPickerOpen] = useState(false);
  /** The document the latest attempt used (so "another document" skips it even after an error). */
  const triedId = useRef<string | undefined>(undefined);

  // Lesson state
  const questionScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [questions, setQuestions] = useState<StudyQuestion[]>([]);
  const [qIndex, setQIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [hearts, setHearts] = useState(heartsFor(count));
  const [correctCount, setCorrectCount] = useState(0);

  // Cards state
  const [queue, setQueue] = useState<StudyCard[]>([]);
  const [deckSize, setDeckSize] = useState(0);
  const [cardIndex, setCardIndex] = useState(0);
  const [knownCount, setKnownCount] = useState(0);
  const retried = useRef(new Set<string>());

  // Results
  const [saved, setSaved] = useState<StudyStats | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const savedOnce = useRef(false);

  useEffect(() => {
    let alive = true;
    setPhase('loading');
    setError(null);
    (async () => {
      try {
        // 1. Pick the document: one the student chose (here, on the Study page or in
        //    the reader), else the course's least recently studied readable file.
        const chosen =
          pickedDoc !== undefined
            ? pickedDoc
            : docUrl && reroll === 0
              ? toStudyMaterial({ id: docId || docUrl, title: docName, file_url: docUrl })
              : null;
        let materials: StudyMaterial[] = [];
        if (courseId) {
          setLoadingLine('Finding your course materials');
          materials = await fetchStudyMaterials(courseId).catch(() => []);
        }
        if (!alive) return;
        setMaterialCount(materials.length);

        let src: StudySource | null = null;
        let note: string | null = null;
        triedId.current = undefined;
        const ordered = chosen ? [chosen] : materials.length ? await orderForStudy(materials, skipId) : [];
        if (ordered.length) {
          setLoadingLine(chosen ? `Reading ${chosen.title}` : 'Reading the document');
          src = await loadFirstUsableSource(ordered, chosen ? 1 : 3);
          if (!alive) return;
          triedId.current = src?.material.id ?? chosen?.id;
          if (!src && chosen) throw new Error(`Couldn't open "${chosen.title}". Check your connection and try again.`);
          if (!src) note = "Couldn't open your course files, so this round is on the course topic instead.";
        } else if (courseId) {
          note = 'No readable course files yet (PDFs or images), so this round is on the course topic.';
        }

        // 2. Generate from it (long rounds arrive in parts).
        const what = mode === 'lesson' ? 'questions' : 'cards';
        setLoadingLine(src ? `From ${src.material.title}` : null);
        const opts = {
          topic,
          courseTitle,
          count,
          source: src,
          onProgress: (ready: number, total: number) => {
            if (alive && total > 25) setLoadingLine(`${src ? `From ${src.material.title}\n` : ''}${ready} of ${total} ${what} ready`);
          },
        };
        let qs: StudyQuestion[] = [];
        let cs: StudyCard[] = [];
        if (mode === 'lesson') qs = await generateLesson(opts);
        else cs = await generateCards(opts);
        if (!alive) return;

        // 3. Fresh round.
        setSource(src);
        setSourceNote(note);
        setQuestions(qs);
        setQIndex(0);
        setSelected(null);
        setChecked(false);
        setHearts(heartsFor(qs.length || count));
        setCorrectCount(0);
        setQueue(cs);
        setDeckSize(cs.length);
        setCardIndex(0);
        setKnownCount(0);
        retried.current.clear();
        if (src) markMaterialStudied(src.material.id).catch(() => {});
        setPhase('play');
      } catch (e: any) {
        if (!alive) return;
        setError(e?.message || 'Something went wrong.');
        setPhase('error');
      }
    })();
    return () => {
      alive = false;
    };
  }, [mode, topic, courseTitle, courseId, count, docUrl, docId, docName, attempt, reroll, skipId, pickedDoc]);

  /** Open the document chooser (only before the first answer). */
  const swapDocument = () => {
    tap();
    setPickerOpen(true);
  };
  const onPickDocument = (m: StudyMaterial | null) => {
    setPickerOpen(false);
    if (m && m.id === source?.material.id) return;
    if (!m) setSkipId(triedId.current ?? source?.material.id);
    setPickedDoc(m);
    setReroll((r) => r + 1);
  };
  const canSwapDocument = materialCount > 0;

  const total = mode === 'lesson' ? questions.length : deckSize;
  const score = mode === 'lesson' ? correctCount : knownCount;
  const progressValue =
    mode === 'lesson'
      ? questions.length
        ? (qIndex + (checked ? 1 : 0)) / questions.length
        : 0
      : deckSize
        ? Math.min(1, cardIndex / Math.max(queue.length, 1))
        : 0;

  // Save the session once, when the results screen appears.
  useEffect(() => {
    if (phase !== 'done' || savedOnce.current || total === 0) return;
    savedOnce.current = true;
    const label = source ? `${topic} · ${source.material.title}` : courseTitle ? `${topic} · ${courseTitle}` : topic;
    recordStudySession(mode, label.slice(0, 120), Math.min(score, total), total)
      .then((s) => {
        setSaved(s);
        queryClient.invalidateQueries({ queryKey: ['studyStats'] });
        queryClient.invalidateQueries({ queryKey: ['leaderboard'] });
      })
      .catch((e) => setSaveError(e?.message || "Couldn't save your XP this time."));
  }, [phase, mode, topic, courseTitle, source, score, total, queryClient]);

  // ---------------------------------------------------------------- lesson
  const question = questions[qIndex];
  const isCorrect = checked && selected === question?.answer;

  const onCheck = () => {
    if (selected === null || !question) return;
    setChecked(true);
    if (selected === question.answer) {
      setCorrectCount((c) => c + 1);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } else {
      setHearts((h) => h - 1);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    }
  };

  const onContinue = () => {
    const outOfHearts = hearts <= 0;
    if (outOfHearts || qIndex >= questions.length - 1) {
      setPhase('done');
      return;
    }
    setQIndex((i) => i + 1);
    setSelected(null);
    setChecked(false);
  };

  // ----------------------------------------------------------------- cards
  const card = queue[cardIndex];
  const flip = useSharedValue(0);
  const [flipped, setFlipped] = useState(false);

  const toggleFlip = () => {
    tap();
    const next = !flipped;
    setFlipped(next);
    flip.value = withSpring(next ? 1 : 0, { damping: 16, stiffness: 160 });
  };

  const rateCard = (knew: boolean) => {
    if (!card) return;
    tap(knew ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium);
    if (knew) setKnownCount((k) => k + 1);
    else if (!retried.current.has(card.front)) {
      // Missed cards come back once at the end of the round.
      retried.current.add(card.front);
      setQueue((q) => [...q, card]);
    }
    flip.value = withTiming(0, { duration: 1 });
    setFlipped(false);
    setCardIndex((i) => i + 1);
  };

  // When the index runs past the queue, the round is over.
  useEffect(() => {
    if (mode === 'cards' && phase === 'play' && queue.length > 0 && cardIndex >= queue.length) setPhase('done');
  }, [mode, phase, cardIndex, queue.length]);

  const frontStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 1000 }, { rotateY: `${interpolate(flip.value, [0, 1], [0, 180])}deg` }],
  }));
  const backStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 1000 }, { rotateY: `${interpolate(flip.value, [0, 1], [180, 360])}deg` }],
  }));

  // -------------------------------------------------------------- progress
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(progressValue, { duration: 350 });
  }, [progressValue, progress]);
  const progressStyle = useAnimatedStyle(() => ({ width: `${Math.max(3, progress.value * 100)}%` }));

  const optionColors = useCallback(
    (i: number) => {
      const neutral = {
        bg: colors.card,
        border: isDarkMode ? 'rgba(255,255,255,0.12)' : '#dcdce3',
        text: colors.text,
        badgeBg: softFill(isDarkMode),
        badgeText: colors.textSecondary,
        dim: false,
      };
      if (!checked) {
        return selected === i
          ? { ...neutral, bg: colors.lavender, border: colors.lavenderText, text: colors.lavenderText, badgeBg: colors.lavenderText, badgeText: '#ffffff' }
          : neutral;
      }
      if (i === question?.answer)
        return { ...neutral, bg: colors.mint, border: colors.mintText, text: colors.mintText, badgeBg: colors.mintText, badgeText: '#ffffff' };
      if (i === selected)
        return { ...neutral, bg: colors.peach, border: colors.peachText, text: colors.peachText, badgeBg: colors.peachText, badgeText: '#ffffff' };
      return { ...neutral, text: colors.textMuted, dim: true };
    },
    [checked, selected, question?.answer, colors, isDarkMode]
  );

  const documentPicker = (
    <StudyDocumentPicker
      visible={pickerOpen}
      courseId={courseId}
      courseLabel={courseTitle ? `${topic} · ${courseTitle}` : topic}
      currentId={source?.material.id}
      onPick={onPickDocument}
      onClose={() => setPickerOpen(false)}
    />
  );

  const xp = useMemo(() => saved?.xp_earned ?? previewXp(mode, Math.min(score, total), Math.max(total, 1)), [saved, mode, score, total]);

  // ================================================================ render
  if (phase === 'loading' || phase === 'error') {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
        <StatusBar barStyle={colors.statusBar} />
        {documentPicker}
        <View style={styles.topBar}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} hitSlop={12}>
            <X size={26} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
        <View style={styles.center}>
          {phase === 'loading' ? (
            <Reanimated.View entering={FadeIn} style={{ alignItems: 'center' }}>
              <View style={[styles.bigIcon, { backgroundColor: colors.lavender }]}>
                <Sparkles size={30} color={colors.lavenderText} />
              </View>
              <Text style={[styles.centerTitle, { color: colors.text }]}>
                {mode === 'lesson' ? 'Preparing your lesson' : 'Making your cards'}
              </Text>
              <Text style={[styles.centerSub, { color: colors.textMuted }]}>
                {(courseTitle ? `${topic} · ${courseTitle}` : topic) + ` · ${count} ${mode === 'lesson' ? 'questions' : 'cards'}`}
              </Text>
              {loadingLine ? (
                <Text style={[styles.centerSub, { color: colors.textMuted, marginTop: 4 }]} numberOfLines={3}>
                  {loadingLine}
                </Text>
              ) : null}
              <LogoSpinner color={colors.textMuted} style={{ marginTop: 22 }} />
            </Reanimated.View>
          ) : (
            <>
              <View style={[styles.bigIcon, { backgroundColor: colors.peach }]}>
                <X size={30} color={colors.peachText} />
              </View>
              <Text style={[styles.centerTitle, { color: colors.text }]}>That didn't work</Text>
              <Text style={[styles.centerSub, { color: colors.textMuted }]}>{error}</Text>
              <TouchableOpacity
                accessibilityRole="button"
                style={[styles.pill, { backgroundColor: colors.primary, marginTop: 26, alignSelf: 'stretch' }]}
                onPress={() => setAttempt((a) => a + 1)}
              >
                <Text style={[styles.pillText, { color: colors.onPrimary }]}>Try again</Text>
              </TouchableOpacity>
              {canSwapDocument && (
                <TouchableOpacity accessibilityRole="button" style={styles.secondary} onPress={swapDocument}>
                  <Text style={[styles.secondaryText, { color: colors.textSecondary }]}>Choose another document</Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  if (phase === 'done') {
    const accuracy = total ? Math.round((Math.min(score, total) / total) * 100) : 0;
    const ranOut = mode === 'lesson' && hearts <= 0;
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
        <StatusBar barStyle={colors.statusBar} />
        <ScrollView contentContainerStyle={styles.resultScroll}>
          <Reanimated.View entering={ZoomIn.springify().damping(14).reduceMotion(ReduceMotion.System)} style={[styles.trophy, { backgroundColor: ranOut ? colors.peach : colors.mint }]}>
            {ranOut ? (
              <Heart size={44} color={colors.peachText} />
            ) : (
              // 3D party popper (Microsoft Fluent Emoji 3D, MIT)
              <Image source={require('../assets/emoji/party.png')} style={styles.partyEmoji} accessibilityLabel="Celebration" />
            )}
          </Reanimated.View>
          <Reanimated.Text entering={FadeInDown.delay(120)} style={[styles.resultTitle, { color: colors.text }]}>
            {ranOut ? 'Out of hearts' : mode === 'lesson' ? 'Lesson complete!' : 'Round complete!'}
          </Reanimated.Text>
          <Reanimated.Text entering={FadeInDown.delay(180)} style={[styles.resultSub, { color: colors.textMuted }]}>
            {ranOut ? 'Good effort. Every try still earns XP.' : accuracy >= 90 ? 'Brilliant work. Keep it going.' : 'Nice practice. A little every day adds up.'}
          </Reanimated.Text>

          <Reanimated.View entering={FadeInDown.delay(260)} style={styles.statRow}>
            <View style={[styles.statBox, { backgroundColor: colors.lavender }]}>
              <Text style={[styles.statLabel, { color: colors.lavenderText }]}>XP earned</Text>
              <Text style={[styles.statValue, { color: colors.lavenderText }]}>+{xp}</Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: colors.mint }]}>
              <Text style={[styles.statLabel, { color: colors.mintText }]}>{mode === 'lesson' ? 'Accuracy' : 'Known'}</Text>
              <Text style={[styles.statValue, { color: colors.mintText }]}>
                {mode === 'lesson' ? `${accuracy}%` : `${Math.min(score, total)}/${total}`}
              </Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: colors.peach }]}>
              <Text style={[styles.statLabel, { color: colors.peachText }]}>Streak</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Flame size={18} color={colors.peachText} fill={colors.peachText} />
                <Text style={[styles.statValue, { color: colors.peachText }]}>{saved ? saved.streak : '–'}</Text>
              </View>
            </View>
          </Reanimated.View>

          {saved?.week_rank ? (
            <Text style={[styles.rankLine, { color: colors.text }]}>
              You're <Text style={{ fontWeight: '700' }}>#{saved.week_rank}</Text> in your class this week
            </Text>
          ) : null}
          {saveError ? <Text style={[styles.rankLine, { color: colors.danger }]}>{saveError}</Text> : null}
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.pill, { backgroundColor: colors.primary }]}
            onPress={() => router.back()}
          >
            <Text style={[styles.pillText, { color: colors.onPrimary }]}>Continue</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" style={styles.secondary} onPress={() => router.replace('/leaderboard')}>
            <Text style={[styles.secondaryText, { color: colors.textSecondary }]}>See leaderboard</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />
      {documentPicker}

      {/* Top bar: close · progress · hearts */}
      <View style={styles.topBar}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quit" onPress={() => router.back()} hitSlop={12}>
          <X size={26} color={colors.textMuted} />
        </TouchableOpacity>
        <View style={[styles.track, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.1)' : '#e6e6ec' }]}>
          <Reanimated.View style={[styles.fill, { backgroundColor: colors.mintText }, progressStyle]} />
        </View>
        {mode === 'lesson' ? (
          <View style={styles.hearts} accessibilityLabel={`${hearts} hearts left`}>
            <Heart size={22} color={colors.danger} fill={colors.danger} />
            <Text style={[styles.heartsText, { color: colors.danger }]}>{Math.max(hearts, 0)}</Text>
          </View>
        ) : (
          <Text style={[styles.counter, { color: colors.textMuted }]}>
            {Math.min(cardIndex + 1, queue.length)}/{queue.length}
          </Text>
        )}
      </View>

      {/* Where the questions come from */}
      {source ? (
        <View style={[styles.sourceChip, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.07)' : '#f0f0f4' }]}>
          <FileText size={15} color={colors.textMuted} />
          <Text style={[styles.sourceText, { color: colors.textSecondary }]} numberOfLines={1}>
            From {source.material.title}
          </Text>
          {canSwapDocument && (mode === 'lesson' ? qIndex === 0 && !checked : cardIndex === 0) && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Choose another document"
              onPress={swapDocument}
              hitSlop={8}
              style={styles.sourceSwap}
            >
              <RefreshCw size={13} color={colors.text} />
              <Text style={[styles.sourceSwapText, { color: colors.text }]}>Change</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : sourceNote ? (
        <Text style={[styles.sourceNote, { color: colors.textMuted }]}>{sourceNote}</Text>
      ) : null}

      {mode === 'lesson' && question ? (
        <>
          <ScrollView
            ref={questionScrollRef}
            contentContainerStyle={styles.questionScroll}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => {
              // Bring the answer note into view once the answer is checked.
              if (checked) questionScrollRef.current?.scrollToEnd({ animated: true });
            }}
          >
            <Reanimated.View key={qIndex} entering={FadeInDown.duration(260).reduceMotion(ReduceMotion.System)}>
              <Text style={[styles.kicker, { color: colors.lavenderText }]}>
                {`Question ${qIndex + 1} of ${questions.length} · ${question.type === 'tf' ? 'True or false' : 'Choose one'}`}
              </Text>
              <Text style={[styles.prompt, { color: colors.text }]}>{question.prompt}</Text>

              {/* True/false sit side by side; multiple choice stacks. */}
              <View style={[styles.options, question.type === 'tf' && styles.optionsTf]}>
                {question.options.map((opt, i) => {
                  const c = optionColors(i);
                  const isTf = question.type === 'tf';
                  const letter = String.fromCharCode(65 + i);
                  const showCheck = checked && i === question.answer;
                  const showCross = checked && i === selected && i !== question.answer;
                  return (
                    <Pressable
                      key={`${qIndex}-${i}`}
                      accessibilityRole="radio"
                      accessibilityLabel={`${letter}. ${opt}`}
                      accessibilityState={{ selected: selected === i, disabled: checked }}
                      disabled={checked}
                      onPress={() => {
                        tap();
                        setSelected(i);
                      }}
                      style={isTf ? styles.optionTf : undefined}
                    >
                      {/* Each option is its own rounded card. Its styles sit on a plain View
                          (not Pressable's style callback, which wasn't being applied on device). */}
                      <View
                        style={[
                          softCardStyle(colors, isDarkMode),
                          styles.option,
                          styles.optionRow,
                          isTf && styles.optionRowTf,
                          { backgroundColor: c.bg, borderColor: c.border, opacity: c.dim ? 0.55 : 1 },
                        ]}
                      >
                        <View style={[styles.optionBadge, { backgroundColor: c.badgeBg }]}>
                          {showCheck ? (
                            <Check size={16} color={c.badgeText} strokeWidth={3} />
                          ) : showCross ? (
                            <X size={16} color={c.badgeText} strokeWidth={3} />
                          ) : (
                            <Text style={[styles.optionLetter, { color: c.badgeText }]}>{letter}</Text>
                          )}
                        </View>
                        <Text style={[styles.optionText, isTf && styles.optionTextTf, { color: c.text }]}>{opt}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              {/* Inline answer note (no pop-up) */}
              {checked && (
                <Reanimated.View
                  entering={FadeInDown.duration(220).reduceMotion(ReduceMotion.System)}
                  style={[
                    styles.answerNote,
                    {
                      backgroundColor: colors.card,
                      borderColor: isDarkMode ? 'rgba(255,255,255,0.1)' : '#e6e6ec',
                      borderLeftColor: isCorrect ? colors.mintText : colors.peachText,
                    },
                  ]}
                  accessibilityLiveRegion="polite"
                >
                  <Text style={[styles.answerNoteTitle, { color: isCorrect ? colors.mintText : colors.peachText }]}>
                    {isCorrect
                      ? 'Correct'
                      : `Not quite. The answer is ${String.fromCharCode(65 + question.answer)}.`}
                  </Text>
                  {!!question.explanation && (
                    <Text style={[styles.answerNoteBody, { color: colors.textSecondary }]}>{question.explanation}</Text>
                  )}
                </Reanimated.View>
              )}
            </Reanimated.View>
          </ScrollView>

          <View style={styles.footer}>
            {checked ? (
              <TouchableOpacity accessibilityRole="button" style={[styles.pill, { backgroundColor: colors.primary }]} onPress={onContinue}>
                <Text style={[styles.pillText, { color: colors.onPrimary }]}>
                  {hearts <= 0 || qIndex >= questions.length - 1 ? 'See results' : 'Continue'}
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                accessibilityRole="button"
                disabled={selected === null}
                style={[styles.pill, { backgroundColor: colors.primary, opacity: selected === null ? 0.35 : 1 }]}
                onPress={onCheck}
              >
                <Text style={[styles.pillText, { color: colors.onPrimary }]}>Check</Text>
              </TouchableOpacity>
            )}
          </View>
        </>
      ) : null}

      {mode === 'cards' && card ? (
        <>
          <View style={styles.cardStage}>
            <Text style={[styles.kicker, { color: colors.lavenderText, textAlign: 'center' }]}>Tap the card to flip it</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={flipped ? card.back : card.front} onPress={toggleFlip} style={styles.cardPress}>
              <Reanimated.View style={[styles.flashcard, { backgroundColor: colors.card }, frontStyle]}>
                <Text style={[styles.cardSide, { color: colors.textMuted }]}>Question</Text>
                <Text style={[styles.cardFront, { color: colors.text }]}>{card.front}</Text>
              </Reanimated.View>
              <Reanimated.View style={[styles.flashcard, styles.cardBack, { backgroundColor: colors.lavender }, backStyle]}>
                <Text style={[styles.cardSide, { color: colors.lavenderText }]}>Answer</Text>
                <Text style={[styles.cardBackText, { color: colors.lavenderText }]}>{card.back}</Text>
              </Reanimated.View>
            </Pressable>
          </View>

          <View style={[styles.footer, styles.rateRow]}>
            <TouchableOpacity
              accessibilityRole="button"
              style={[styles.pill, styles.ratePill, { backgroundColor: colors.peach }]}
              onPress={() => rateCard(false)}
            >
              <RotateCcw size={17} color={colors.peachText} />
              <Text style={[styles.pillText, { color: colors.peachText }]}>Still learning</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              style={[styles.pill, styles.ratePill, { backgroundColor: colors.mint }]}
              onPress={() => rateCard(true)}
            >
              <Check size={18} color={colors.mintText} strokeWidth={2.6} />
              <Text style={[styles.pillText, { color: colors.mintText }]}>I knew it</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, height: 56 },
  track: { flex: 1, height: 14, borderRadius: 7, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 7 },
  hearts: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heartsText: { fontSize: 17, fontWeight: '700' },
  counter: { fontSize: 15, fontWeight: '600', minWidth: 36, textAlign: 'right' },
  sourceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginHorizontal: 24,
    marginTop: 2,
    paddingLeft: 12,
    paddingRight: 6,
    height: 34,
    borderRadius: 17,
    alignSelf: 'flex-start',
    maxWidth: '88%',
  },
  sourceText: { fontSize: 13, fontWeight: '600', flexShrink: 1 },
  sourceSwap: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 5 },
  sourceSwapText: { fontSize: 13, fontWeight: '700' },
  sourceNote: { fontSize: 13, lineHeight: 18, marginHorizontal: 24, marginTop: 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingBottom: 60 },
  bigIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  centerTitle: { fontSize: 24, fontWeight: '700', letterSpacing: -0.4, textAlign: 'center' },
  centerSub: { fontSize: 15.5, lineHeight: 22, textAlign: 'center', marginTop: 8 },
  questionScroll: { paddingHorizontal: 24, paddingTop: 18, paddingBottom: 24 },
  kicker: { fontSize: 14, fontWeight: '600', marginBottom: 10 },
  prompt: { fontSize: 24, fontWeight: '700', letterSpacing: -0.4, lineHeight: 31 },
  options: { marginTop: 26, gap: 12 },
  optionsTf: { flexDirection: 'row' },
  option: {
    borderWidth: 1.5,
    borderRadius: 18,
    paddingVertical: 14,
    paddingLeft: 14,
    paddingRight: 18,
    minHeight: 62,
  },
  optionTf: { flex: 1 },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  optionRowTf: { justifyContent: 'center', gap: 10, paddingLeft: 12, paddingRight: 12 },
  optionBadge: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  optionLetter: { fontSize: 15, fontWeight: '700' },
  optionText: { flex: 1, fontSize: 16, fontWeight: '500', lineHeight: 22 },
  optionTextTf: { flex: 0, fontSize: 16.5, fontWeight: '600' },
  answerNote: {
    marginTop: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderLeftWidth: 4,
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 6,
  },
  answerNoteTitle: { fontSize: 16, fontWeight: '700' },
  answerNoteBody: { fontSize: 15, lineHeight: 21 },
  footer: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 12 },
  pill: { height: 56, borderRadius: 999, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  pillText: { fontSize: 17, fontWeight: '600' },
  secondary: { alignSelf: 'center', paddingVertical: 14 },
  secondaryText: { fontSize: 15.5, fontWeight: '500' },
  cardStage: { flex: 1, paddingHorizontal: 24, justifyContent: 'center' },
  cardPress: { height: 340, marginTop: 6 },
  flashcard: {
    ...StyleSheet.absoluteFill,
    borderRadius: 30,
    padding: 26,
    justifyContent: 'center',
    backfaceVisibility: 'hidden',
    shadowColor: '#1e1e3c',
    shadowOpacity: 0.1,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
    elevation: 4,
  },
  cardBack: {},
  cardSide: { position: 'absolute', top: 22, left: 26, fontSize: 13, fontWeight: '600' },
  cardFront: { fontSize: 26, fontWeight: '700', letterSpacing: -0.5, lineHeight: 33, textAlign: 'center' },
  cardBackText: { fontSize: 19, fontWeight: '500', lineHeight: 27, textAlign: 'center' },
  rateRow: { flexDirection: 'row', gap: 12 },
  ratePill: { flex: 1 },
  resultScroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 30 },
  trophy: { width: 120, height: 120, borderRadius: 60, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  partyEmoji: { width: 76, height: 76, transform: [{ rotate: '-8deg' }] },
  resultTitle: { fontSize: 30, fontWeight: '700', letterSpacing: -0.7, textAlign: 'center' },
  resultSub: { fontSize: 16, lineHeight: 23, textAlign: 'center', marginTop: 8 },
  statRow: { flexDirection: 'row', gap: 10, marginTop: 30, alignSelf: 'stretch' },
  statBox: { flex: 1, borderRadius: 20, paddingVertical: 16, alignItems: 'center', gap: 6 },
  statLabel: { fontSize: 12.5, fontWeight: '600' },
  statValue: { fontSize: 22, fontWeight: '700' },
  rankLine: { fontSize: 15.5, marginTop: 22, textAlign: 'center' },
});
