import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Check, CheckCircle2, Maximize2, X, ZoomIn } from 'lucide-react-native';
import { apiFetch } from '../services/apiClient';
import { HomeworkItem, SiblingChild } from '../types/models';

interface Props {
  primaryColor: string;
  child: SiblingChild;
}

export function HomeworkFeedScreen({ primaryColor, child }: Props) {
  const [items, setItems] = useState<HomeworkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [zoomUri, setZoomUri] = useState<string | null>(null);
  const [zoomScale, setZoomScale] = useState<1 | 2>(1);
  const [error, setError] = useState<string | null>(null);

  const loadHomework = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = child.class_id ? `?classId=${encodeURIComponent(child.class_id)}` : '';
      const res = await apiFetch<{ homework: HomeworkItem[] }>(`/homework${qs}`);
      setItems(
        res.homework.filter((h) => !h.student_id || h.student_id === child.id)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch homework');
    } finally {
      setLoading(false);
    }
  }, [child.class_id, child.id]);

  useEffect(() => {
    void loadHomework();
  }, [loadHomework]);

  async function handleAcknowledge(homeworkId: string) {
    try {
      await apiFetch(`/homework/${homeworkId}/acknowledge`, {
        method: 'POST',
        body: JSON.stringify({ studentId: child.id }),
      });
      setItems((prev) =>
        prev.map((hw) =>
          hw.id === homeworkId ? { ...hw, acknowledged: true } : hw
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not mark done');
    }
  }

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.heading}>
          Homework Diary &bull; {child.full_name} ({child.class_name})
        </Text>

        {loading && <ActivityIndicator size="small" color={primaryColor} />}
        {error && <Text style={styles.errorText}>{error}</Text>}

        {!loading && items.length === 0 && (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              No homework posted yet for {child.class_name}.
            </Text>
          </View>
        )}

        {items.map((hw) => (
          <View key={hw.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={[styles.subjectPill, { color: primaryColor }]}>
                {hw.subject}
              </Text>
              <Text style={styles.dueText}>
                {hw.due_date ? `Due ${hw.due_date.slice(0, 10)}` : 'Daily Task'}
              </Text>
            </View>

            <Text style={styles.title}>{hw.title}</Text>
            <Text style={styles.desc}>{hw.description}</Text>

            {Array.isArray(hw.attachment_urls) && hw.attachment_urls.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.thumbRow}>
                {hw.attachment_urls.map((uri, idx) => (
                  <TouchableOpacity
                    key={`${hw.id}-img-${idx}`}
                    onPress={() => {
                      setZoomUri(uri);
                      setZoomScale(1);
                    }}
                    style={styles.thumbWrap}
                  >
                    <Image source={{ uri }} style={styles.thumb} resizeMode="cover" />
                    <View style={styles.zoomBadge}>
                      <Maximize2 size={12} color="#FFFFFF" />
                    </View>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}

            <View style={styles.footerRow}>
              <Text style={styles.teacherMeta}>
                By {hw.teacher_name || 'Class Teacher'}
              </Text>

              {hw.acknowledged ? (
                <View style={styles.doneBadge}>
                  <CheckCircle2 size={14} color="#15803D" />
                  <Text style={styles.doneText}>Marked Done</Text>
                </View>
              ) : (
                <TouchableOpacity
                  onPress={() => void handleAcknowledge(hw.id)}
                  style={[styles.ackBtn, { backgroundColor: primaryColor }]}
                >
                  <Check size={14} color="#FFFFFF" />
                  <Text style={styles.ackBtnText}>Mark Done</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        ))}
      </ScrollView>

      {/* Zoomable Blackboard Photo Modal */}
      <Modal visible={Boolean(zoomUri)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalTopBar}>
            <TouchableOpacity
              onPress={() => setZoomScale((s) => (s === 1 ? 2 : 1))}
              style={styles.modalBtn}
            >
              <ZoomIn size={18} color="#FFFFFF" />
              <Text style={styles.modalBtnText}>{zoomScale}x Zoom</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setZoomUri(null)}
              style={styles.modalBtn}
            >
              <X size={20} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
          {zoomUri && (
            <ScrollView
              horizontal
              maximumZoomScale={3}
              minimumZoomScale={1}
              contentContainerStyle={styles.zoomContainer}
            >
              <Image
                source={{ uri: zoomUri }}
                style={{
                  width: 340 * zoomScale,
                  height: 440 * zoomScale,
                }}
                resizeMode="contain"
              />
            </ScrollView>
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, gap: 12 },
  heading: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  errorText: { fontSize: 12, color: '#DC2626' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyText: { fontSize: 12, color: '#64748B' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  subjectPill: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  dueText: { fontSize: 11, color: '#64748B' },
  title: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  desc: { fontSize: 13, color: '#334155', lineHeight: 19 },
  thumbRow: { marginTop: 4 },
  thumbWrap: { marginRight: 10, position: 'relative' },
  thumb: { width: 120, height: 84, borderRadius: 8, backgroundColor: '#E2E8F0' },
  zoomBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    backgroundColor: 'rgba(15,23,42,0.75)',
    borderRadius: 6,
    padding: 4,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10,
  },
  teacherMeta: { fontSize: 11, color: '#64748B' },
  doneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  doneText: { fontSize: 11, fontWeight: '700', color: '#15803D' },
  ackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  ackBtnText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    paddingTop: 44,
  },
  modalTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  modalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  modalBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  zoomContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
});
