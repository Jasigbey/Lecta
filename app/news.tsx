import React, { useState, useMemo } from 'react';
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
import { SafeAreaView } from 'react-native-safe-area-context';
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

const CATEGORY_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  Campus: { bg: '#eff6ff', text: '#2563eb', border: '#bfdbfe' },
  Tech: { bg: '#f5f3ff', text: '#7c3aed', border: '#ddd6fe' },
  Academic: { bg: '#f0fdf4', text: '#16a34a', border: '#bbf7d0' },
  Career: { bg: '#fff7ed', text: '#ea580c', border: '#fed7aa' },
  Events: { bg: '#fff1f2', text: '#e11d48', border: '#fecdd3' },
};

export default function NewsScreen() {
  const { colors, isDarkMode } = useTheme();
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
        message: `${article.title}\n\n${article.summary}\n\nRead more on Lecta.`,
      });
    } catch (e) {
      console.error('Error sharing news article:', e);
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
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />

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
        <TouchableOpacity
          style={[
            styles.backBtn,
            { backgroundColor: colors.card, borderColor: colors.cardBorder },
          ]}
          onPress={() => router.back()}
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
            Live Academic & Technology Feeds
          </Text>
        </View>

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

        {/* Featured Story */}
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
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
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
});
