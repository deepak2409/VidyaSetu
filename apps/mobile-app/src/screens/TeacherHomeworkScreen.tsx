import * as ImagePicker from 'expo-image-picker';
import React, { useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Camera, CheckCircle2, ImagePlus, Send } from 'lucide-react-native';
import { apiFetch } from '../services/apiClient';

interface Props {
  primaryColor: string;
}

export function TeacherHomeworkScreen({ primaryColor }: Props) {
  const [classId, setClassId] = useState('33333333-3333-4333-8333-333333330051');
  const [subject, setSubject] = useState('Mathematics');
  const [title, setTitle] = useState('Chapter 7 Fractions Practice');
  const [description, setDescription] = useState(
    'Solve questions 1-10 from the blackboard photo in your math notebook.'
  );
  const [dueDate, setDueDate] = useState('2026-12-15');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function pickPhoto(useCamera: boolean) {
    setErrorMsg(null);
    if (useCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setErrorMsg('Camera permission is required to photograph the blackboard.');
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      if (!res.canceled && res.assets[0]) {
        setPhotoUri(res.assets[0].uri);
      }
    } else {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setErrorMsg('Media library permission is required to select a photo.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      if (!res.canceled && res.assets[0]) {
        setPhotoUri(res.assets[0].uri);
      }
    }
  }

  async function handlePublishHomework() {
    setUploading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const attachmentUrls: string[] = [];

      if (photoUri) {
        const presign = await apiFetch<{
          key: string;
          uploadUrl: string | null;
          configured: boolean;
        }>('/homework/media/presign', {
          method: 'POST',
          body: JSON.stringify({
            fileName: `blackboard-${Date.now()}.jpg`,
            contentType: 'image/jpeg',
            folder: 'homework',
          }),
        });

        if (presign.configured && presign.uploadUrl) {
          const imgResp = await fetch(photoUri);
          const blob = await imgResp.blob();
          const putResp = await fetch(presign.uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': 'image/jpeg' },
            body: blob,
          });
          if (!putResp.ok) {
            throw new Error(`S3 upload failed (${putResp.status})`);
          }
          attachmentUrls.push(presign.uploadUrl.split('?')[0]);
        } else {
          // Local/dev fallback key reference when S3 credentials are not configured
          attachmentUrls.push(photoUri);
        }
      }

      await apiFetch('/homework', {
        method: 'POST',
        body: JSON.stringify({
          classId,
          subject,
          title,
          description,
          dueDate,
          attachmentUrls,
        }),
      });

      setStatusMsg(
        `Homework published for ${subject}${photoUri ? ' with blackboard attachment' : ''}.`
      );
      setPhotoUri(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to publish homework');
    } finally {
      setUploading(false);
    }
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.title}>Post Class Homework &amp; Blackboard Photo</Text>

        <Text style={styles.label}>Class ID</Text>
        <TextInput
          value={classId}
          onChangeText={setClassId}
          style={styles.input}
        />

        <Text style={styles.label}>Subject</Text>
        <TextInput
          value={subject}
          onChangeText={setSubject}
          style={styles.input}
        />

        <Text style={styles.label}>Homework Title</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          style={styles.input}
        />

        <Text style={styles.label}>Instructions</Text>
        <TextInput
          value={description}
          onChangeText={setDescription}
          multiline
          numberOfLines={3}
          style={[styles.input, styles.multiline]}
        />

        <Text style={styles.label}>Due Date (YYYY-MM-DD)</Text>
        <TextInput
          value={dueDate}
          onChangeText={setDueDate}
          style={styles.input}
        />

        <View style={styles.photoBtnRow}>
          <TouchableOpacity
            onPress={() => void pickPhoto(true)}
            style={styles.photoBtn}
          >
            <Camera size={16} color={primaryColor} />
            <Text style={[styles.photoBtnText, { color: primaryColor }]}>
              Camera Blackboard
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => void pickPhoto(false)}
            style={styles.photoBtn}
          >
            <ImagePlus size={16} color={primaryColor} />
            <Text style={[styles.photoBtnText, { color: primaryColor }]}>
              Gallery Photo
            </Text>
          </TouchableOpacity>
        </View>

        {photoUri && (
          <Image source={{ uri: photoUri }} style={styles.preview} resizeMode="cover" />
        )}

        {statusMsg && (
          <View style={styles.okBanner}>
            <CheckCircle2 size={16} color="#15803D" />
            <Text style={styles.okText}>{statusMsg}</Text>
          </View>
        )}
        {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}

        <TouchableOpacity
          disabled={uploading}
          onPress={() => void handlePublishHomework()}
          style={[styles.publishBtn, { backgroundColor: primaryColor }]}
        >
          <Send size={15} color="#FFFFFF" />
          <Text style={styles.publishText}>
            {uploading ? 'Uploading to S3 & Publishing...' : 'Publish Homework'}
          </Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  title: { fontSize: 16, fontWeight: '700', color: '#0F172A', marginBottom: 4 },
  label: { fontSize: 11, fontWeight: '600', color: '#64748B', marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  multiline: { minHeight: 72, textAlignVertical: 'top' },
  photoBtnRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
  photoBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
  },
  photoBtnText: { fontSize: 12, fontWeight: '700' },
  preview: {
    width: '100%',
    height: 160,
    borderRadius: 10,
    marginTop: 6,
    backgroundColor: '#E2E8F0',
  },
  okBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F0FDF4',
    padding: 10,
    borderRadius: 8,
  },
  okText: { fontSize: 12, color: '#166534', flex: 1 },
  errorText: { fontSize: 12, color: '#DC2626' },
  publishBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 10,
    marginTop: 8,
  },
  publishText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
});
