import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { HelpCircle, Calendar, Lightbulb, GraduationCap } from 'lucide-react-native';
import { Books3D as BookOpen } from '../common/Emoji3D';
import { Course } from '../../lib/courses-data';

interface QuickPromptsProps {
  onSelectPrompt: (promptText: string) => void;
  colors: any;
  courses?: Course[];
}

export function QuickPrompts({ onSelectPrompt, colors, courses = [] }: QuickPromptsProps) {
  const dynamicPrompts = useMemo(() => {
    if (!courses || courses.length === 0) {
      return [
        { id: 'p1', title: 'Explain Concept', icon: BookOpen, prompt: 'Explain the core principles and key concepts of my current courses.' },
        { id: 'p2', title: 'Quiz Me', icon: HelpCircle, prompt: 'Generate 5 multiple choice quiz questions to test my understanding.' },
        { id: 'p3', title: 'Study Plan', icon: Calendar, prompt: 'Create a realistic 3-day revision study timetable for my courses.' },
        { id: 'p4', title: 'Exam Summary', icon: Lightbulb, prompt: 'Summarize the most important exam topics and formulas.' },
      ];
    }

    // Build personalized prompts dynamically from student courses
    const prompts = [];
    if (courses[0]) {
      prompts.push({
        id: 'c-0',
        title: `${courses[0].code} Summary`,
        icon: BookOpen,
        prompt: `Explain the core concepts and fundamental topics in ${courses[0].code} (${courses[0].title}).`,
      });
    }
    if (courses[1]) {
      prompts.push({
        id: 'c-1',
        title: `${courses[1].code} Quiz`,
        icon: HelpCircle,
        prompt: `Generate 5 test practice questions with answers for ${courses[1].code} (${courses[1].title}).`,
      });
    } else {
      prompts.push({
        id: 'c-quiz',
        title: 'Practice Quiz',
        icon: HelpCircle,
        prompt: 'Generate a 5-question test with explanations for my study topics.',
      });
    }
    prompts.push({
      id: 'c-plan',
      title: 'Revision Plan',
      icon: Calendar,
      prompt: `Create a structured revision schedule covering my registered courses: ${courses.map((c) => c.code).join(', ')}.`,
    });
    if (courses[2]) {
      prompts.push({
        id: 'c-2',
        title: `${courses[2].code} Breakdown`,
        icon: Lightbulb,
        prompt: `Break down the most challenging topics in ${courses[2].code} (${courses[2].title}) into simple steps.`,
      });
    } else {
      prompts.push({
        id: 'c-tips',
        title: 'Study Tips',
        icon: GraduationCap,
        prompt: 'Give me 3 high-yield study techniques and mnemonic tips for my upcoming exams.',
      });
    }

    return prompts;
  }, [courses]);

  return (
    <View style={styles.container}>
      <Text style={[styles.title, { color: colors.textSecondary }]}>
        Suggested Study Topics
      </Text>
      <View style={styles.grid}>
        {dynamicPrompts.map((item, idx) => {
          const IconComponent = item.icon;
          return (
            <TouchableOpacity accessibilityRole="button"
              key={item.id ? `${item.id}-${idx}` : `prompt-${idx}`}
              style={[
                styles.chip,
                { backgroundColor: colors.card, borderColor: colors.cardBorder },
              ]}
              onPress={() => onSelectPrompt(item.prompt)}
              activeOpacity={0.7}
            >
              <IconComponent size={15} color={colors.primary} />
              <Text style={[styles.chipText, { color: colors.text }]}>
                {item.title}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 16,
    marginBottom: 8,
  },
  title: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
