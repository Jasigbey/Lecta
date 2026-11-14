import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  StyleSheet,
  StatusBar,
  Share,
  Dimensions,
  Animated,
  PanResponder,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Newspaper,
  Search,
  X,
  Bookmark,
  Share2,
  ChevronLeft,
  Clock,
  User,
  Flame,
  ArrowRight,
  ChevronRight,
} from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import {
  NewsArticle,
  NewsCategory,
  NEWS_CATEGORIES,
  MOCK_NEWS_ARTICLES,
  getBookmarkedNewsIds,
  toggleBookmarkNews,
} from '../../lib/news-data';
import { LinkifiedText } from '../common/LinkifiedText';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const CATEGORY_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  Campus: { bg: '#eff6ff', text: '#2563eb', border: '#bfdbfe' },
  Tech: { bg: '#f5f3ff', text: '#7c3aed', border: '#ddd6fe' },
  Academic: { bg: '#f0fdf4', text: '#16a34a', border: '#bbf7d0' },
  Career: { bg: '#fff7ed', text: '#ea580c', border: '#fed7aa' },
  Events: { bg: '#fff1f2', text: '#e11d48', border: '#fecdd3' },
};

interface NewsDrawerProps {
  visible: boolean;
  slideAnim?: Animated.Value;
  onClose: () => void;
  onOpen?: () => void;
}

export function NewsDrawer({
  visible,
  slideAnim: externalSlideAnim,
  onClose,
  onOpen,
}: NewsDrawerProps) {
  const { colors, isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();
  const [selectedCategory, setSelectedCategory] = useState<NewsCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);
  const [showOnlyBookmarks, setShowOnlyBookmarks] = useState(false);
  const [activeArticle, setActiveArticle] = useState<NewsArticle | null>(null);

  const fallbackSlideAnim = useRef(new Animated.Value(-SCREEN_WIDTH)).current;
  const slideAnim = externalSlideAnim || fallbackSlideAnim;

  useEffect(() => {
    loadBookmarks();
  }, []);

  useEffect(() => {
    if (visible && !externalSlideAnim) {
      Animated.spring(slideAnim, {
        toValue: 0,
        damping: 26,
        mass: 0.8,
        stiffness: 240,
        useNativeDriver: true,
      }).start();
    }
    if (visible) {
      loadBookmarks();
    }
  }, [visible, slideAnim, externalSlideAnim]);

  const loadBookmarks = async () => {
    const ids = await getBookmarkedNewsIds();
    setBookmarkedIds(ids);
  };

  const handleToggleBookmark = async (articleId: string) => {
    const isBookmarked = await toggleBookmarkNews(articleId);
    setBookmarkedIds((prev) =>
      isBookmarked ? [...prev, articleId] : prev.filter((id) => id !== articleId)
    );
  };

  const handleShare = async (article: NewsArticle) => {
    try {
      await Share.share({
        title: article.title,
        message: `${article.title}\n\n${article.summary}\n\nRead more on Lecta.`,
      });
    } catch (e) {
      console.error('Error sharing news article:', e);
    }
  };

  const handleCloseSmooth = () => {
    Animated.spring(slideAnim, {
      toValue: -SCREEN_WIDTH,
      damping: 26,
      mass: 0.8,
      stiffness: 240,
      useNativeDriver: true,
    }).start(() => {
      onClose();
    });
  };

  // Real-time gesture responder inside the drawer:
  // Tracks finger 1:1 when swiping right-to-left to close
  const drawerPanResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gestureState) => {
        // Activate only on distinct horizontal drag to the left
        return (
          gestureState.dx < -12 &&
          Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.5
        );
      },
      onPanResponderMove: (_, gestureState) => {
        // Move drawer towards left under finger in real time
        const newX = Math.min(0, gestureState.dx);
        slideAnim.setValue(newX);
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dx < -SCREEN_WIDTH * 0.22 || gestureState.vx < -0.35) {
          // Snap closed
          Animated.spring(slideAnim, {
            toValue: -SCREEN_WIDTH,
            damping: 26,
            mass: 0.8,
            stiffness: 240,
            velocity: gestureState.vx,
            useNativeDriver: true,
          }).start(() => {
            onClose();
          });
        } else {
          // Snap back open
          Animated.spring(slideAnim, {
            toValue: 0,
            damping: 26,
            mass: 0.8,
            stiffness: 240,
            velocity: gestureState.vx,
            useNativeDriver: true,
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(slideAnim, {
          toValue: 0,
          damping: 26,
          mass: 0.8,
          stiffness: 240,
          useNativeDriver: true,
        }).start();
      },
    })
  ).current;

  // Filter articles
  const filteredArticles = useMemo(() => {
    return MOCK_NEWS_ARTICLES.filter((item) => {
      const matchesCategory =
        selectedCategory === 'All' || item.category === selectedCategory;
      const matchesSearch =
        item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.summary.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.author.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesBookmark = !showOnlyBookmarks || bookmarkedIds.includes(item.id);
      return matchesCategory && matchesSearch && matchesBookmark;
    });
  }, [selectedCategory, searchQuery, showOnlyBookmarks, bookmarkedIds]);

  const featuredArticle = useMemo(() => {
    return MOCK_NEWS_ARTICLES.find((a) => a.isFeatured && a.isBreaking) || MOCK_NEWS_ARTICLES[0];
  }, []);

  // Backdrop opacity interpolates synchronously with drawer translation
  const backdropOpacity = slideAnim.interpolate({
    inputRange: [-SCREEN_WIDTH, 0],
    outputRange: [0, 0.65],
    extrapolate: 'clamp',
  });

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents={visible ? 'box-none' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'yes' : 'no-hide-descendants'}
    >
      {/* Dimming Backdrop Overlay */}
      <Animated.View
        style={[
          styles.backdrop,
          {
            opacity: backdropOpacity,
          },
        ]}
        pointerEvents={visible ? 'auto' : 'none'}
      >
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={handleCloseSmooth}
        />
      </Animated.View>

      {/* Slide-In News Panel */}
      <Animated.View
        style={[
          styles.drawerRoot,
          {
            backgroundColor: colors.background,
            transform: [{ translateX: slideAnim }],
          },
        ]}
        pointerEvents={visible ? 'auto' : 'none'}
        {...drawerPanResponder.panHandlers}
      >
        <StatusBar barStyle={colors.statusBar} />

        {/* Header */}
        <View
          style={[
            styles.header,
            {
              backgroundColor: colors.background,
              borderBottomColor: colors.cardBorder,
              paddingTop: Math.max(insets.top, 14) + 6,
            },
          ]}
        >
          <TouchableOpacity
            style={[
              styles.backBtn,
              { backgroundColor: colors.card, borderColor: colors.cardBorder },
            ]}
            onPress={handleCloseSmooth}
            activeOpacity={0.7}
          >
            <ChevronLeft size={22} color={colors.text} />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <View style={styles.headerTitleRow}>
              <Newspaper size={19} color={colors.primary} />
              <Text style={[styles.headerTitle, { color: colors.text }]}>Campus News</Text>
            </View>
            <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
              Swipe left ➔ to close · Live Academic Feeds
            </Text>
          </View>

          {/* Bookmark Filter Toggle */}
          <TouchableOpacity
            style={[
              styles.iconBtn,
              {
                backgroundColor: showOnlyBookmarks
                  ? isDarkMode
                    ? '#1e3a8a30'
                    : '#eff6ff'
                  : colors.card,
                borderColor: showOnlyBookmarks ? colors.primary : colors.cardBorder,
              },
            ]}
            onPress={() => setShowOnlyBookmarks((prev) => !prev)}
            activeOpacity={0.7}
          >
            <Bookmark
              size={18}
              color={showOnlyBookmarks ? colors.primary : colors.text}
              fill={showOnlyBookmarks ? colors.primary : 'none'}
            />
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Search Input */}
          <View
            style={[
              styles.searchBox,
              { backgroundColor: colors.inputBg, borderColor: colors.cardBorder },
            ]}
          >
            <Search size={16} color={colors.textMuted} />
            <TextInput
              style={[styles.searchInput, { color: colors.text }]}
              placeholder="Search campus headlines, internships, tech news..."
              placeholderTextColor={colors.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <X size={16} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          {/* Horizontal Category Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.categoriesScroll}
            contentContainerStyle={styles.categoriesContent}
          >
            {NEWS_CATEGORIES.map((cat) => {
              const isSelected = selectedCategory === cat;
              return (
                <TouchableOpacity
                  key={cat}
                  style={[
                    styles.categoryChip,
                    {
                      backgroundColor: isSelected ? colors.primary : colors.card,
                      borderColor: isSelected ? colors.primary : colors.cardBorder,
                    },
                  ]}
                  onPress={() => setSelectedCategory(cat)}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.categoryChipText,
                      { color: isSelected ? '#ffffff' : colors.textSecondary },
                      isSelected && { fontWeight: '800' },
                    ]}
                  >
                    {cat}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Featured Breaking News Spotlight */}
          {!searchQuery && !showOnlyBookmarks && selectedCategory === 'All' && featuredArticle && (
            <TouchableOpacity
              style={[
                styles.featuredCard,
                { backgroundColor: colors.primary, shadowColor: colors.primary },
              ]}
              onPress={() => setActiveArticle(featuredArticle)}
              activeOpacity={0.9}
            >
              <View style={styles.featuredBadgeRow}>
                <View style={styles.breakingBadge}>
                  <Flame size={12} color="#ef4444" fill="#ef4444" />
                  <Text style={styles.breakingBadgeText}>BREAKING SPOTLIGHT</Text>
                </View>
                <Text style={styles.featuredReadTime}>{featuredArticle.readTime}</Text>
              </View>

              <Text style={styles.featuredTitle} numberOfLines={3}>
                {featuredArticle.title}
              </Text>

              <Text style={styles.featuredSummary} numberOfLines={2}>
                {featuredArticle.summary}
              </Text>

              <View style={styles.featuredFooter}>
                <View style={styles.featuredMetaRow}>
                  <Text style={styles.featuredSource}>{featuredArticle.source}</Text>
                  <Text style={styles.featuredDot}>•</Text>
                  <Text style={styles.featuredDate}>{featuredArticle.publishedAt}</Text>
                </View>
                <View style={styles.featuredReadBtn}>
                  <Text style={styles.featuredReadBtnText}>Read Story</Text>
                  <ArrowRight size={14} color="#ffffff" />
                </View>
              </View>
            </TouchableOpacity>
          )}

          {/* News Feed List Header */}
          <View style={styles.feedHeaderRow}>
            <Text style={[styles.feedSectionTitle, { color: colors.text }]}>
              {showOnlyBookmarks
                ? 'Saved Articles'
                : selectedCategory === 'All'
                ? 'Latest Campus Feed'
                : `${selectedCategory} Updates`}
            </Text>
            <Text style={[styles.feedCount, { color: colors.textSecondary }]}>
              {filteredArticles.length} article{filteredArticles.length !== 1 ? 's' : ''}
            </Text>
          </View>

          {/* Feed List Items */}
          {filteredArticles.length === 0 ? (
            <View style={[styles.emptyBox, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
              <Newspaper size={38} color={colors.textMuted} style={{ marginBottom: 10 }} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No Articles Found</Text>
              <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                {showOnlyBookmarks
                  ? 'You have not saved any news articles yet. Tap the bookmark icon on any story to save it here.'
                  : 'No news matching your filter criteria. Try selecting another category or clearing your search.'}
              </Text>
            </View>
          ) : (
            filteredArticles.map((article) => {
              const isBookmarked = bookmarkedIds.includes(article.id);
              const catColors = CATEGORY_COLORS[article.category] || CATEGORY_COLORS.Campus;

              return (
                <TouchableOpacity
                  key={article.id}
                  style={[
                    styles.newsCard,
                    { backgroundColor: colors.card, borderColor: colors.cardBorder },
                  ]}
                  onPress={() => setActiveArticle(article)}
                  activeOpacity={0.82}
                >
                  <View style={styles.cardHeaderRow}>
                    <View
                      style={[
                        styles.categoryTag,
                        {
                          backgroundColor: isDarkMode ? '#1a1a1a' : catColors.bg,
                          borderColor: isDarkMode ? '#262626' : catColors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.categoryTagText,
                          { color: isDarkMode ? '#60a5fa' : catColors.text },
                        ]}
                      >
                        {article.category.toUpperCase()}
                      </Text>
                    </View>

                    <View style={styles.cardHeaderActions}>
                      <TouchableOpacity
                        style={styles.cardActionIcon}
                        onPress={() => handleToggleBookmark(article.id)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Bookmark
                          size={16}
                          color={isBookmarked ? colors.primary : colors.textMuted}
                          fill={isBookmarked ? colors.primary : 'none'}
                        />
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.cardActionIcon}
                        onPress={() => handleShare(article)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Share2 size={16} color={colors.textMuted} />
                      </TouchableOpacity>
                    </View>
                  </View>

                  <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={2}>
                    {article.title}
                  </Text>

                  <Text style={[styles.cardSummary, { color: colors.textSecondary }]} numberOfLines={2}>
                    {article.summary}
                  </Text>

                  <View style={[styles.cardFooter, { borderTopColor: colors.cardBorder }]}>
                    <View style={styles.cardFooterMeta}>
                      <Text style={[styles.cardSource, { color: colors.textSecondary }]} numberOfLines={1}>
                        {article.source}
                      </Text>
                      <Text style={[styles.cardDot, { color: colors.textMuted }]}>•</Text>
                      <Text style={[styles.cardTime, { color: colors.textMuted }]}>
                        {article.publishedAt}
                      </Text>
                    </View>
                    <View style={styles.readTimeBadge}>
                      <Clock size={11} color={colors.textMuted} />
                      <Text style={[styles.readTimeText, { color: colors.textMuted }]}>
                        {article.readTime}
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })
          )}

          <View style={{ height: 40 }} />
        </ScrollView>

        {/* Full Article Reader Modal */}
        {activeArticle && (
          <Modal
            visible={!!activeArticle}
            animationType="slide"
            presentationStyle="pageSheet"
            onRequestClose={() => setActiveArticle(null)}
          >
            <View style={[styles.modalRoot, { backgroundColor: colors.background }]}>
              <StatusBar barStyle={colors.statusBar} />

              <View
                style={[
                  styles.modalHeader,
                  {
                    backgroundColor: colors.background,
                    borderBottomColor: colors.cardBorder,
                  },
                ]}
              >
                <TouchableOpacity
                  style={[
                    styles.backBtn,
                    { backgroundColor: colors.card, borderColor: colors.cardBorder },
                  ]}
                  onPress={() => setActiveArticle(null)}
                  activeOpacity={0.7}
                >
                  <ChevronLeft size={22} color={colors.text} />
                </TouchableOpacity>

                <View style={{ flex: 1, alignItems: 'center' }}>
                  <Text style={[styles.modalHeaderCategory, { color: colors.textSecondary }]}>
                    {activeArticle.category.toUpperCase()} NEWS
                  </Text>
                </View>

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity
                    style={[
                      styles.iconBtn,
                      { backgroundColor: colors.card, borderColor: colors.cardBorder },
                    ]}
                    onPress={() => handleToggleBookmark(activeArticle.id)}
                    activeOpacity={0.7}
                  >
                    <Bookmark
                      size={18}
                      color={bookmarkedIds.includes(activeArticle.id) ? colors.primary : colors.text}
                      fill={bookmarkedIds.includes(activeArticle.id) ? colors.primary : 'none'}
                    />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.iconBtn,
                      { backgroundColor: colors.card, borderColor: colors.cardBorder },
                    ]}
                    onPress={() => handleShare(activeArticle)}
                    activeOpacity={0.7}
                  >
                    <Share2 size={18} color={colors.text} />
                  </TouchableOpacity>
                </View>
              </View>

              <ScrollView
                style={styles.modalScroll}
                contentContainerStyle={styles.modalScrollContent}
                showsVerticalScrollIndicator={false}
              >
                <View
                  style={[
                    styles.categoryTag,
                    {
                      alignSelf: 'flex-start',
                      backgroundColor: isDarkMode ? '#1a1a1a' : '#eff6ff',
                      borderColor: isDarkMode ? '#262626' : '#bfdbfe',
                      marginBottom: 12,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.categoryTagText,
                      { color: isDarkMode ? '#60a5fa' : '#2563eb' },
                    ]}
                  >
                    {activeArticle.category.toUpperCase()}
                  </Text>
                </View>

                <Text style={[styles.modalArticleTitle, { color: colors.text }]}>
                  {activeArticle.title}
                </Text>

                <View
                  style={[
                    styles.authorRow,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.cardBorder,
                    },
                  ]}
                >
                  <View style={[styles.authorAvatar, { backgroundColor: colors.primary }]}>
                    <User size={16} color="#ffffff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.authorName, { color: colors.text }]}>
                      {activeArticle.author}
                    </Text>
                    <Text style={[styles.authorSource, { color: colors.textSecondary }]}>
                      {activeArticle.source} · {activeArticle.publishedAt}
                    </Text>
                  </View>
                  <View style={styles.modalReadTimeBadge}>
                    <Clock size={12} color={colors.textSecondary} />
                    <Text style={[styles.modalReadTimeText, { color: colors.textSecondary }]}>
                      {activeArticle.readTime}
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.summaryLeadBox,
                    {
                      backgroundColor: isDarkMode ? '#121212' : '#f8faff',
                      borderColor: colors.cardBorder,
                    },
                  ]}
                >
                  <LinkifiedText
                    text={activeArticle.summary}
                    style={[styles.summaryLeadText, { color: colors.text }]}
                    linkStyle={{ color: colors.primary, textDecorationLine: 'underline', fontWeight: '700' }}
                  />
                </View>

                <LinkifiedText
                  text={activeArticle.content}
                  style={[styles.articleBody, { color: colors.text }]}
                  linkStyle={{ color: colors.primary, textDecorationLine: 'underline', fontWeight: '600' }}
                />

                <View style={{ height: 60 }} />
              </ScrollView>
            </View>
          </Modal>
        )}
      </Animated.View>
    </View>
  );
}

/**
 * Modern News Teaser Hero Card for Dashboard
 */
export function NewsTeaserCard({ onPress }: { onPress: () => void }) {
  const { colors, isDarkMode } = useTheme();
  const topStory = MOCK_NEWS_ARTICLES[0];

  return (
    <TouchableOpacity
      style={[styles.teaserCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
      activeOpacity={0.88}
      onPress={onPress}
    >
      <View style={styles.teaserHeader}>
        <View style={styles.teaserTagPill}>
          <Newspaper size={13} color="#2563eb" />
          <Text style={styles.teaserTagText}>CAMPUS NEWS</Text>
        </View>

        <View style={styles.swipeHintPill}>
          <ArrowRight size={12} color="#059669" />
          <Text style={styles.swipeHintText}>Swipe Screen Right to Open</Text>
        </View>
      </View>

      <Text style={[styles.teaserTitle, { color: colors.text }]} numberOfLines={2}>
        {topStory.title}
      </Text>

      <Text style={[styles.teaserSummary, { color: colors.textSecondary }]} numberOfLines={2}>
        {topStory.summary}
      </Text>

      <View style={[styles.teaserFooter, { borderTopColor: colors.cardBorder }]}>
        <View style={styles.teaserFooterMeta}>
          <Text style={[styles.teaserSource, { color: colors.textSecondary }]}>
            {topStory.source}
          </Text>
          <Text style={[styles.teaserDot, { color: colors.textMuted }]}>•</Text>
          <Text style={[styles.teaserTime, { color: colors.textMuted }]}>
            {topStory.publishedAt}
          </Text>
        </View>

        <View style={styles.teaserArrowWrap}>
          <Text style={styles.teaserOpenText}>Open Feed</Text>
          <ChevronRight size={14} color="#2563eb" />
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#000000',
    zIndex: 9998,
  },
  drawerRoot: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: SCREEN_WIDTH,
    zIndex: 9999,
    elevation: 25,
    shadowColor: '#000000',
    shadowOpacity: 0.45,
    shadowRadius: 20,
    shadowOffset: { width: 4, height: 0 },
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 20) + 10 : 48,
    paddingBottom: 14,
    borderBottomWidth: 1,
    gap: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  headerSubtitle: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 60,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    gap: 10,
    marginBottom: 14,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    padding: 0,
  },
  categoriesScroll: {
    marginBottom: 16,
  },
  categoriesContent: {
    gap: 8,
  },
  categoryChip: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  categoryChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  featuredCard: {
    borderRadius: 20,
    padding: 18,
    marginBottom: 20,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  featuredBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  breakingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ffffff',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  breakingBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#ef4444',
    letterSpacing: 0.5,
  },
  featuredReadTime: {
    fontSize: 11,
    fontWeight: '600',
    color: '#ffffff',
    opacity: 0.9,
  },
  featuredTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#ffffff',
    lineHeight: 22,
    marginBottom: 8,
  },
  featuredSummary: {
    fontSize: 12,
    fontWeight: '500',
    color: '#ffffff',
    opacity: 0.9,
    lineHeight: 18,
    marginBottom: 14,
  },
  featuredFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.25)',
    paddingTop: 10,
  },
  featuredMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  featuredSource: {
    fontSize: 11,
    fontWeight: '700',
    color: '#ffffff',
  },
  featuredDot: {
    color: 'rgba(255,255,255,0.6)',
  },
  featuredDate: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.8)',
  },
  featuredReadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.25)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  featuredReadBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
  },
  feedHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  feedSectionTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  feedCount: {
    fontSize: 12,
    fontWeight: '500',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
    borderRadius: 20,
    borderWidth: 1,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 16,
  },
  newsCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    marginBottom: 12,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  categoryTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  categoryTagText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  cardHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cardActionIcon: {
    padding: 2,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 21,
    marginBottom: 6,
  },
  cardSummary: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 18,
    marginBottom: 12,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 10,
  },
  cardFooterMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
  },
  cardSource: {
    fontSize: 11,
    fontWeight: '700',
  },
  cardDot: {
    fontSize: 11,
  },
  cardTime: {
    fontSize: 11,
  },
  readTimeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  readTimeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  modalRoot: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 20 : 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    gap: 10,
  },
  modalHeaderCategory: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  modalScroll: {
    flex: 1,
  },
  modalScrollContent: {
    padding: 20,
  },
  modalArticleTitle: {
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 30,
    marginBottom: 16,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 18,
  },
  authorAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  authorName: {
    fontSize: 13,
    fontWeight: '700',
  },
  authorSource: {
    fontSize: 11,
    marginTop: 2,
  },
  modalReadTimeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  modalReadTimeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  summaryLeadBox: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 18,
  },
  summaryLeadText: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 22,
    fontStyle: 'italic',
  },
  articleBody: {
    fontSize: 15,
    fontWeight: '400',
    lineHeight: 26,
  },
  teaserCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    marginBottom: 20,
    shadowColor: '#000000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  teaserHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  teaserTagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#eff6ff',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  teaserTagText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#2563eb',
    letterSpacing: 0.5,
  },
  swipeHintPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#10b98115',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  swipeHintText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#059669',
  },
  teaserTitle: {
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 21,
    marginBottom: 6,
  },
  teaserSummary: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 18,
    marginBottom: 12,
  },
  teaserFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 10,
  },
  teaserFooterMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  teaserSource: {
    fontSize: 11,
    fontWeight: '700',
  },
  teaserDot: {
    fontSize: 11,
  },
  teaserTime: {
    fontSize: 11,
  },
  teaserArrowWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  teaserOpenText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2563eb',
  },
});
