import React, { useState, useMemo, useRef } from 'react';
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
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView, BlurTargetView } from 'expo-blur';
import { router } from 'expo-router';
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
} from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import {
  NewsArticle,
  NewsCategory,
  NEWS_CATEGORIES,
  MOCK_NEWS_ARTICLES,
  getBookmarkedNewsIds,
  toggleBookmarkNews,
} from '../lib/news-data';
import { HeaderButton } from '../components/common/HeaderButton';
import { log } from '../lib/logger';
import { styles } from '../styles/news.styles';

import { PressableScale } from '../components/common/PressableScale';
const CATEGORY_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  Campus: { bg: '#f4f4f5', text: '#171717', border: '#e5e5e5' },
  Tech: { bg: '#f4f4f5', text: '#262626', border: '#d4d4d4' },
  Academic: { bg: '#e5e5e5', text: '#171717', border: '#d4d4d4' },
  Career: { bg: '#f4f4f5', text: '#404040', border: '#e5e5e5' },
  Events: { bg: '#f4f4f5', text: '#525252', border: '#d4d4d4' },
};

export default function NewsScreen() {
  const { colors, isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();
  const blurTargetRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<NewsCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);
  const [showOnlyBookmarks, setShowOnlyBookmarks] = useState(false);
  const [activeArticle, setActiveArticle] = useState<NewsArticle | null>(null);

  React.useEffect(() => {
    getBookmarkedNewsIds().then(setBookmarkedIds);
  }, []);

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
        message: `${article.title}\n\n${article.summary}\n\nRead more on Echo.`,
      });
    } catch (e) {
      log.error('Error sharing news article:', e);
    }
  };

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

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={colors.statusBar} />
      <BlurTargetView ref={blurTargetRef} style={{ flex: 1 }}>
        <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>

      {/* Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.background,
            borderBottomColor: colors.cardBorder,
          },
        ]}
      >
        <HeaderButton accessibilityLabel="Go back"
          style={[
            styles.backBtn,
            { backgroundColor: colors.card, borderColor: colors.cardBorder },
          ]}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <ChevronLeft size={22} color={colors.text} />
        </HeaderButton>

        <View style={styles.headerCenter}>
          <View style={styles.headerTitleRow}>
            <Newspaper size={19} color={colors.primary} />
            <Text style={[styles.headerTitle, { color: colors.text }]}>Campus News</Text>
          </View>
          <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
            Live Academic & Technology Feeds
          </Text>
        </View>

        <TouchableOpacity accessibilityRole="button"
          style={[
            styles.iconBtn,
            {
              backgroundColor: showOnlyBookmarks
                ? isDarkMode
                  ? '#73737330'
                  : '#f4f4f5'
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
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={() => setSearchQuery('')}>
              <X size={16} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        {/* Categories Horizontal */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.categoriesScroll}
          contentContainerStyle={styles.categoriesContent}
        >
          {NEWS_CATEGORIES.map((cat) => {
            const isSelected = selectedCategory === cat;
            return (
              <TouchableOpacity accessibilityRole="button"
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
                    { color: isSelected ? colors.onPrimary : colors.textSecondary },
                    isSelected && { fontWeight: '600' },
                  ]}
                >
                  {cat}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Featured Story */}
        {!searchQuery && !showOnlyBookmarks && selectedCategory === 'All' && featuredArticle && (
          <PressableScale accessibilityRole="button"
            style={[
              styles.featuredCard,
              { backgroundColor: colors.lavender, shadowOpacity: 0, elevation: 0 },
            ]}
            onPress={() => setActiveArticle(featuredArticle)}
            activeOpacity={0.9}
          >
            <View style={styles.featuredBadgeRow}>
              <View style={[styles.breakingBadge, { backgroundColor: colors.card }]}>
                <Flame size={12} color={colors.peachText} fill={colors.peachText} />
                <Text style={[styles.breakingBadgeText, { color: colors.peachText }]}>Spotlight</Text>
              </View>
              <Text style={[styles.featuredReadTime, { color: colors.lavenderText }]}>{featuredArticle.readTime}</Text>
            </View>

            <Text style={[styles.featuredTitle, { color: colors.text }]} numberOfLines={3}>
              {featuredArticle.title}
            </Text>

            <Text style={[styles.featuredSummary, { color: colors.lavenderText }]} numberOfLines={2}>
              {featuredArticle.summary}
            </Text>

            <View style={styles.featuredFooter}>
              <View style={styles.featuredMetaRow}>
                <Text style={[styles.featuredSource, { color: colors.text }]}>{featuredArticle.source}</Text>
                <Text style={[styles.featuredDot, { color: colors.lavenderText }]}>•</Text>
                <Text style={[styles.featuredDate, { color: colors.lavenderText }]}>{featuredArticle.publishedAt}</Text>
              </View>
              <View style={[styles.featuredReadBtn, { backgroundColor: colors.primary }]}>
                <Text style={[styles.featuredReadBtnText, { color: colors.onPrimary }]}>Read story</Text>
                <ArrowRight size={14} color={colors.onPrimary} />
              </View>
            </View>
          </PressableScale>
        )}

        {/* Section Header */}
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

        {/* Article Cards */}
        {filteredArticles.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <Newspaper size={38} color={colors.textMuted} style={{ marginBottom: 10 }} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No Articles Found</Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              {showOnlyBookmarks
                ? 'You have not saved any news articles yet.'
                : 'No news matching your filter criteria. Try clearing search.'}
            </Text>
          </View>
        ) : (
          filteredArticles.map((article) => {
            const isBookmarked = bookmarkedIds.includes(article.id);
            const catColors = CATEGORY_COLORS[article.category] || CATEGORY_COLORS.Campus;

            return (
              <PressableScale accessibilityRole="button"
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
                        { color: isDarkMode ? '#d4d4d4' : catColors.text },
                      ]}
                    >
                      {article.category.toUpperCase()}
                    </Text>
                  </View>

                  <View style={styles.cardHeaderActions}>
                    <TouchableOpacity accessibilityRole="button"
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

                    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share"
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
              </PressableScale>
            );
          })
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Article Reader Modal */}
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
              <HeaderButton accessibilityLabel="Go back"
                style={[
                  styles.backBtn,
                  { backgroundColor: colors.card, borderColor: colors.cardBorder },
                ]}
                onPress={() => setActiveArticle(null)}
                activeOpacity={0.7}
              >
                <ChevronLeft size={22} color={colors.text} />
              </HeaderButton>

              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={[styles.modalHeaderCategory, { color: colors.textSecondary }]}>
                  {activeArticle.category.toUpperCase()} NEWS
                </Text>
              </View>

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity accessibilityRole="button"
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

                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share"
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
                    backgroundColor: isDarkMode ? '#1a1a1a' : '#f4f4f5',
                    borderColor: isDarkMode ? '#262626' : '#e5e5e5',
                    marginBottom: 12,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.categoryTagText,
                    { color: isDarkMode ? '#d4d4d4' : '#171717' },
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
                  <User size={16} color={colors.onPrimary} />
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
                    backgroundColor: isDarkMode ? '#121212' : '#f6f6f8',
                    borderColor: colors.cardBorder,
                  },
                ]}
              >
                <Text style={[styles.summaryLeadText, { color: colors.text }]}>
                  {activeArticle.summary}
                </Text>
              </View>

              <Text style={[styles.articleBody, { color: colors.text }]}>
                {activeArticle.content}
              </Text>

              <View style={{ height: 60 }} />
            </ScrollView>
          </View>
        </Modal>
      )}
        </SafeAreaView>
      </BlurTargetView>

      {/* Full-Screen Blur Overlay with Coming Soon */}
      <View style={styles.comingSoonOverlay} pointerEvents="auto">
        <BlurView
          blurTarget={blurTargetRef}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={isDarkMode ? 80 : 88}
          tint={isDarkMode ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: isDarkMode
                ? 'rgba(0, 0, 0, 0.38)'
                : 'rgba(248, 250, 252, 0.36)',
            },
          ]}
        />
        <HeaderButton accessibilityLabel="Go back"
          style={[
            styles.backBtn,
            styles.comingSoonBackBtn,
            {
              top: Math.max(insets.top, 12) + 12,
              backgroundColor: colors.card,
              borderColor: colors.cardBorder,
            },
          ]}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <ChevronLeft size={22} color={colors.text} />
        </HeaderButton>
        <View style={styles.comingSoonContent}>
          <View style={styles.comingSoonHeaderRow}>
            <View
              style={[
                styles.comingSoonBadge,
                {
                  backgroundColor: colors.primary,
                  shadowColor: colors.primary,
                },
              ]}
            >
              <Newspaper size={22} color={colors.onPrimary} />
            </View>
            <Text style={[styles.comingSoonTitle, { color: colors.text }]}>
              News
            </Text>
          </View>
          <Text style={[styles.comingSoonText, { color: colors.textSecondary }]}>
            Coming soon...
          </Text>
        </View>
      </View>
    </View>
  );
}
