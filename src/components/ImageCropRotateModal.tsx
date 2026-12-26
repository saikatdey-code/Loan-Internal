/**
 * ImageCropRotateModal — Interactive preview, crop, and rotate modal
 * displayed after capturing a photo with Camera or choosing from Gallery,
 * before confirming upload in PersonalInfoScreen and SHGDetailsScreen.
 */
import { Colors } from '../constants/colors';
import Modal from './AccountModal';
import React, {useState, useEffect, useRef, useMemo} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  Dimensions,
  PanResponder,
  ActivityIndicator,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import Svg, {Path} from 'react-native-svg';

export interface CropRotateResult {
  cropX: number; // normalized 0..1
  cropY: number; // normalized 0..1
  cropWidth: number; // normalized 0..1
  cropHeight: number; // normalized 0..1
  rotation: number; // 0 | 90 | 180 | 270
  didEdit: boolean;
}

interface ImageCropRotateModalProps {
  visible: boolean;
  imageUri: string | null;
  originalWidth?: number;
  originalHeight?: number;
  fileSize?: number;
  title?: string;
  isProcessing?: boolean;
  onCancel: () => void;
  onConfirm: (result: CropRotateResult) => void;
}

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} = Dimensions.get('window');
const STAGE_PAD = 20;
const MAX_CANVAS_W = SCREEN_WIDTH - 32 - STAGE_PAD * 2;
const MAX_CANVAS_H = Math.round(SCREEN_HEIGHT * 0.5);
const MIN_CROP_PX = 48;

type DragHandle =
  | 'tl'
  | 'tr'
  | 'bl'
  | 'br'
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'move'
  | null;

const ImageCropRotateModal: React.FC<ImageCropRotateModalProps> = ({
  visible,
  imageUri,
  originalWidth,
  originalHeight,
  fileSize,
  title = 'Preview, Crop & Rotate',
  isProcessing = false,
  onCancel,
  onConfirm,
}) => {
  const [imgSize, setImgSize] = useState<{w: number; h: number}>({
    w: originalWidth || 1000,
    h: originalHeight || 1000,
  });
  const [rotation, setRotation] = useState<number>(0);
  const [aspectMode, setAspectMode] = useState<'free' | '1:1' | '3:4' | '4:3'>('free');

  // Compute fitted display box for the current rotation
  const isRotatedOdd = rotation === 90 || rotation === 270;
  const effectiveW = isRotatedOdd ? imgSize.h : imgSize.w;
  const effectiveH = isRotatedOdd ? imgSize.w : imgSize.h;
  const scale = Math.min(
    MAX_CANVAS_W / Math.max(1, effectiveW),
    MAX_CANVAS_H / Math.max(1, effectiveH),
  );
  const displayW = Math.max(100, Math.round(effectiveW * scale));
  const displayH = Math.max(100, Math.round(effectiveH * scale));

  const [crop, setCrop] = useState<CropRect>({
    x: 0,
    y: 0,
    w: displayW,
    h: displayH,
  });

  const cropRef = useRef<CropRect>(crop);
  cropRef.current = crop;
  const displayRef = useRef<{w: number; h: number}>({w: displayW, h: displayH});
  displayRef.current = {w: displayW, h: displayH};

  // Load natural dimensions when modal opens or URI changes
  useEffect(() => {
    if (!visible || !imageUri) {
      return;
    }
    setRotation(0);
    setAspectMode('free');

    if (originalWidth && originalHeight) {
      setImgSize({w: originalWidth, h: originalHeight});
    } else {
      Image.getSize(
        imageUri,
        (w, h) => {
          if (w > 0 && h > 0) {
            setImgSize({w, h});
          }
        },
        () => {
          setImgSize({w: 1000, h: 1000});
        },
      );
    }
  }, [visible, imageUri, originalWidth, originalHeight]);

  // Reset crop box to full image whenever displayW/displayH changes
  useEffect(() => {
    setCrop({x: 0, y: 0, w: displayW, h: displayH});
  }, [displayW, displayH]);

  const applyAspectPreset = (mode: 'free' | '1:1' | '3:4' | '4:3') => {
    setAspectMode(mode);
    if (mode === 'free') {
      setCrop({x: 0, y: 0, w: displayW, h: displayH});
      return;
    }
    const targetRatio =
      mode === '1:1' ? 1 : mode === '3:4' ? 3 / 4 : 4 / 3;
    let w = displayW;
    let h = w / targetRatio;
    if (h > displayH) {
      h = displayH;
      w = h * targetRatio;
    }
    w = Math.round(w);
    h = Math.round(h);
    setCrop({
      x: Math.round((displayW - w) / 2),
      y: Math.round((displayH - h) / 2),
      w,
      h,
    });
  };

  const startCropRef = useRef<CropRect>({x: 0, y: 0, w: displayW, h: displayH});
  const activeHandleRef = useRef<DragHandle>(null);
  const [activeHandle, setActiveHandle] = useState<DragHandle>(null);

  const detectHandle = (px: number, py: number, c: CropRect): DragHandle => {
    const cornerRadius = 34;
    const edgeThreshold = 26;

    const corners: Array<{id: DragHandle; cx: number; cy: number}> = [
      {id: 'tl', cx: c.x, cy: c.y},
      {id: 'tr', cx: c.x + c.w, cy: c.y},
      {id: 'bl', cx: c.x, cy: c.y + c.h},
      {id: 'br', cx: c.x + c.w, cy: c.y + c.h},
    ];

    let bestCorner: DragHandle = null;
    let bestDist = cornerRadius;
    for (const corner of corners) {
      const d = Math.hypot(px - corner.cx, py - corner.cy);
      if (d <= bestDist) {
        bestDist = d;
        bestCorner = corner.id;
      }
    }
    if (bestCorner) {
      return bestCorner;
    }

    // Check edges (with generous 26px hit zone)
    if (py >= c.y - edgeThreshold && py <= c.y + c.h + edgeThreshold) {
      if (Math.abs(px - c.x) <= edgeThreshold) {
        return 'left';
      }
      if (Math.abs(px - (c.x + c.w)) <= edgeThreshold) {
        return 'right';
      }
    }
    if (px >= c.x - edgeThreshold && px <= c.x + c.w + edgeThreshold) {
      if (Math.abs(py - c.y) <= edgeThreshold) {
        return 'top';
      }
      if (Math.abs(py - (c.y + c.h)) <= edgeThreshold) {
        return 'bottom';
      }
    }

    // Inside box => move
    if (px >= c.x && px <= c.x + c.w && py >= c.y && py <= c.y + c.h) {
      return 'move';
    }

    // Outside => snap nearest corner
    let nearest: DragHandle = 'br';
    let minD = Infinity;
    for (const corner of corners) {
      const d = Math.hypot(px - corner.cx, py - corner.cy);
      if (d < minD) {
        minD = d;
        nearest = corner.id;
      }
    }
    return nearest;
  };

  const cropPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: evt => {
          const c = {...cropRef.current};
          startCropRef.current = c;
          const px = evt.nativeEvent.locationX - STAGE_PAD;
          const py = evt.nativeEvent.locationY - STAGE_PAD;
          const handle = detectHandle(px, py, c);
          activeHandleRef.current = handle;
          setActiveHandle(handle);
        },
        onPanResponderMove: (_, gesture) => {
          const handle = activeHandleRef.current;
          if (!handle) {
            return;
          }
          const s = startCropRef.current;
          const dw = displayRef.current.w;
          const dh = displayRef.current.h;

          if (handle === 'move') {
            const nx = Math.max(0, Math.min(dw - s.w, s.x + gesture.dx));
            const ny = Math.max(0, Math.min(dh - s.h, s.y + gesture.dy));
            setCrop({x: nx, y: ny, w: s.w, h: s.h});
            return;
          }

          let {x, y, w, h} = s;

          if (handle === 'tl' || handle === 'left' || handle === 'bl') {
            const newX = Math.max(0, Math.min(s.x + s.w - MIN_CROP_PX, s.x + gesture.dx));
            w = s.x + s.w - newX;
            x = newX;
          }
          if (handle === 'tr' || handle === 'right' || handle === 'br') {
            const newRight = Math.min(dw, Math.max(s.x + MIN_CROP_PX, s.x + s.w + gesture.dx));
            w = newRight - s.x;
          }
          if (handle === 'tl' || handle === 'top' || handle === 'tr') {
            const newY = Math.max(0, Math.min(s.y + s.h - MIN_CROP_PX, s.y + gesture.dy));
            h = s.y + s.h - newY;
            y = newY;
          }
          if (handle === 'bl' || handle === 'bottom' || handle === 'br') {
            const newBottom = Math.min(dh, Math.max(s.y + MIN_CROP_PX, s.y + s.h + gesture.dy));
            h = newBottom - s.y;
          }

          setAspectMode('free');
          setCrop({x, y, w, h});
        },
        onPanResponderRelease: () => {
          activeHandleRef.current = null;
          setActiveHandle(null);
        },
        onPanResponderTerminate: () => {
          activeHandleRef.current = null;
          setActiveHandle(null);
        },
      }),
    [],
  );

  const handleRotateLeft = () => {
    setAspectMode('free');
    setRotation(prev => (prev + 270) % 360);
  };

  const handleRotateRight = () => {
    setAspectMode('free');
    setRotation(prev => (prev + 90) % 360);
  };

  const handleReset = () => {
    setRotation(0);
    setAspectMode('free');
    setCrop({x: 0, y: 0, w: displayW, h: displayH});
  };

  const handleConfirmPress = () => {
    const cropX = Math.max(0, Math.min(1, crop.x / displayW));
    const cropY = Math.max(0, Math.min(1, crop.y / displayH));
    const cropWidth = Math.max(0.05, Math.min(1 - cropX, crop.w / displayW));
    const cropHeight = Math.max(0.05, Math.min(1 - cropY, crop.h / displayH));
    const didEdit =
      rotation !== 0 ||
      cropX > 0.005 ||
      cropY > 0.005 ||
      cropWidth < 0.995 ||
      cropHeight < 0.995;

    onConfirm({
      cropX,
      cropY,
      cropWidth,
      cropHeight,
      rotation,
      didEdit,
    });
  };

  const imageElementW = isRotatedOdd ? displayH : displayW;
  const imageElementH = isRotatedOdd ? displayW : displayH;

  return (
    <Modal
      visible={visible && Boolean(imageUri)}
        showWatermark={false}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onCancel}>
      <SafeAreaView style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={onCancel}
            disabled={isProcessing}
            style={styles.headerCancelBtn}
            activeOpacity={0.7}>
            <Text style={styles.headerCancelText}>Cancel</Text>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>{title}</Text>
            {typeof fileSize === 'number' && fileSize > 0 ? (
              <Text style={styles.headerSubtitle}>
                Original: {(fileSize / 1024).toFixed(0)} KB · Drag any corner or edge
              </Text>
            ) : (
              <Text style={styles.headerSubtitle}>Drag any corner or edge to crop</Text>
            )}
          </View>
          <TouchableOpacity
            onPress={handleReset}
            disabled={isProcessing}
            style={styles.headerResetBtn}
            activeOpacity={0.7}>
            <Text style={styles.headerResetText}>Reset</Text>
          </TouchableOpacity>
        </View>

        {/* Preview & Crop Canvas */}
        <View style={styles.canvasWrapper}>
          {imageUri && (
            <View
              style={[
                styles.cropOuterStage,
                {width: displayW + STAGE_PAD * 2, height: displayH + STAGE_PAD * 2},
              ]}
              {...cropPanResponder.panHandlers}>
              {/* Inner clipped image + dim overlay */}
              <View
                pointerEvents="none"
                style={[
                  styles.imageStage,
                  {
                    left: STAGE_PAD,
                    top: STAGE_PAD,
                    width: displayW,
                    height: displayH,
                  },
                ]}>
                <Image
                  source={{uri: imageUri}}
                  style={{
                    width: imageElementW,
                    height: imageElementH,
                    transform: [{rotate: `${rotation}deg`}],
                  }}
                  resizeMode="cover"
                />

                {/* Dimmed overlays outside the crop box */}
                <View
                  style={[styles.dimOverlay, {top: 0, left: 0, right: 0, height: crop.y}]}
                />
                <View
                  style={[
                    styles.dimOverlay,
                    {
                      top: crop.y + crop.h,
                      left: 0,
                      right: 0,
                      bottom: 0,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.dimOverlay,
                    {top: crop.y, left: 0, width: crop.x, height: crop.h},
                  ]}
                />
                <View
                  style={[
                    styles.dimOverlay,
                    {
                      top: crop.y,
                      left: crop.x + crop.w,
                      right: 0,
                      height: crop.h,
                    },
                  ]}
                />
              </View>

              {/* Unclipped Crop Box + Corner & Edge Handles */}
              <View
                pointerEvents="none"
                style={[
                  styles.cropBox,
                  {
                    left: STAGE_PAD + crop.x,
                    top: STAGE_PAD + crop.y,
                    width: crop.w,
                    height: crop.h,
                  },
                ]}>
                {/* Rule of thirds grid */}
                <View style={[styles.gridLineV, {left: '33.3%'}]} />
                <View style={[styles.gridLineV, {left: '66.6%'}]} />
                <View style={[styles.gridLineH, {top: '33.3%'}]} />
                <View style={[styles.gridLineH, {top: '66.6%'}]} />

                {/* Corner Handles */}
                <View style={[styles.cornerTouch, styles.cornerTL]}>
                  <View
                    style={[
                      styles.cornerBracket,
                      styles.bracketTL,
                      activeHandle === 'tl' && styles.cornerBracketActive,
                    ]}
                  />
                </View>
                <View style={[styles.cornerTouch, styles.cornerTR]}>
                  <View
                    style={[
                      styles.cornerBracket,
                      styles.bracketTR,
                      activeHandle === 'tr' && styles.cornerBracketActive,
                    ]}
                  />
                </View>
                <View style={[styles.cornerTouch, styles.cornerBL]}>
                  <View
                    style={[
                      styles.cornerBracket,
                      styles.bracketBL,
                      activeHandle === 'bl' && styles.cornerBracketActive,
                    ]}
                  />
                </View>
                <View style={[styles.cornerTouch, styles.cornerBR]}>
                  <View
                    style={[
                      styles.cornerBracket,
                      styles.bracketBR,
                      activeHandle === 'br' && styles.cornerBracketActive,
                    ]}
                  />
                </View>

                {/* Edge Pill Handles */}
                <View
                  style={[
                    styles.edgePillH,
                    styles.edgeTop,
                    activeHandle === 'top' && styles.edgePillActive,
                  ]}
                />
                <View
                  style={[
                    styles.edgePillH,
                    styles.edgeBottom,
                    activeHandle === 'bottom' && styles.edgePillActive,
                  ]}
                />
                <View
                  style={[
                    styles.edgePillV,
                    styles.edgeLeft,
                    activeHandle === 'left' && styles.edgePillActive,
                  ]}
                />
                <View
                  style={[
                    styles.edgePillV,
                    styles.edgeRight,
                    activeHandle === 'right' && styles.edgePillActive,
                  ]}
                />
              </View>
            </View>
          )}
        </View>

        {/* Controls: Aspect Ratios & Rotate */}
        <View style={styles.controlsContainer}>
          {/* Aspect Ratio Pills */}
          <View style={styles.aspectRow}>
            {(['free', '1:1', '3:4', '4:3'] as const).map(mode => (
              <TouchableOpacity
                key={mode}
                style={[
                  styles.aspectPill,
                  aspectMode === mode && styles.aspectPillActive,
                ]}
                onPress={() => applyAspectPreset(mode)}
                disabled={isProcessing}
                activeOpacity={0.7}>
                <Text
                  style={[
                    styles.aspectPillText,
                    aspectMode === mode && styles.aspectPillTextActive,
                  ]}>
                  {mode === 'free' ? 'Free' : mode}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Rotate Buttons */}
          <View style={styles.rotateRow}>
            <TouchableOpacity
              style={styles.rotateButton}
              onPress={handleRotateLeft}
              disabled={isProcessing}
              activeOpacity={0.75}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M3 12C3 7.02944 7.02944 3 12 3C16.9706 3 21 7.02944 21 12C21 16.9706 16.9706 21 12 21C8.73 21 5.87 19.25 4.29 16.64"
                  stroke="#E2E8F0"
                  strokeWidth={2}
                  strokeLinecap="round"
                />
                <Path
                  d="M3 7V12H8"
                  stroke="#E2E8F0"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
              <Text style={styles.rotateButtonText}>Rotate Left</Text>
            </TouchableOpacity>

            <View style={styles.rotationBadge}>
              <Text style={styles.rotationBadgeText}>{rotation}°</Text>
            </View>

            <TouchableOpacity
              style={styles.rotateButton}
              onPress={handleRotateRight}
              disabled={isProcessing}
              activeOpacity={0.75}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M21 12C21 7.02944 16.9706 3 12 3C7.02944 3 3 7.02944 3 12C3 16.9706 7.02944 21 12 21C15.27 21 18.13 19.25 19.71 16.64"
                  stroke="#E2E8F0"
                  strokeWidth={2}
                  strokeLinecap="round"
                />
                <Path
                  d="M21 7V12H16"
                  stroke="#E2E8F0"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
              <Text style={styles.rotateButtonText}>Rotate Right</Text>
            </TouchableOpacity>
          </View>

          {/* Confirm CTA */}
          <TouchableOpacity
            style={[
              styles.confirmButton,
              isProcessing && styles.confirmButtonDisabled,
            ]}
            onPress={handleConfirmPress}
            disabled={isProcessing}
            activeOpacity={0.85}>
            {isProcessing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.confirmButtonText}>Confirm & Use Photo</Text>
            )}
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  headerCancelBtn: {
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  headerCancelText: {
    color: '#94A3B8',
    fontSize: 15,
    fontWeight: '600',
  },
  headerCenter: {
    alignItems: 'center',
    flex: 1,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  headerSubtitle: {
    color: '#94A3B8',
    fontSize: 11,
    marginTop: 2,
  },
  headerResetBtn: {
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  headerResetText: {
    color: Colors.primaryMedium,
    fontSize: 14,
    fontWeight: '600',
  },
  canvasWrapper: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  cropOuterStage: {
    position: 'relative',
  },
  imageStage: {
    position: 'absolute',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#020617',
    borderRadius: 6,
  },
  dimOverlay: {
    position: 'absolute',
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
  },
  cropBox: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  gridLineV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  gridLineH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  cornerTouch: {
    position: 'absolute',
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cornerTL: {top: -12, left: -12},
  cornerTR: {top: -12, right: -12},
  cornerBL: {bottom: -12, left: -12},
  cornerBR: {bottom: -12, right: -12},
  cornerBracket: {
    width: 22,
    height: 22,
    borderColor: Colors.primaryMedium,
  },
  cornerBracketActive: {
    borderColor: Colors.primaryMedium,
    transform: [{scale: 1.15}],
  },
  bracketTL: {borderTopWidth: 4, borderLeftWidth: 4},
  bracketTR: {borderTopWidth: 4, borderRightWidth: 4},
  bracketBL: {borderBottomWidth: 4, borderLeftWidth: 4},
  bracketBR: {borderBottomWidth: 4, borderRightWidth: 4},
  edgePillH: {
    position: 'absolute',
    width: 34,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
    alignSelf: 'center',
  },
  edgePillV: {
    position: 'absolute',
    width: 5,
    height: 34,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  edgeTop: {top: -3, left: '50%', marginLeft: -17},
  edgeBottom: {bottom: -3, left: '50%', marginLeft: -17},
  edgeLeft: {left: -3, top: '50%', marginTop: -17},
  edgeRight: {right: -3, top: '50%', marginTop: -17},
  edgePillActive: {
    backgroundColor: Colors.primaryMedium,
    transform: [{scale: 1.2}],
  },
  controlsContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    backgroundColor: '#1E293B',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  aspectRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    marginBottom: 12,
  },
  aspectPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#334155',
  },
  aspectPillActive: {
    backgroundColor: Colors.primary,
  },
  aspectPillText: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
  },
  aspectPillTextActive: {
    color: '#FFFFFF',
  },
  rotateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    gap: 10,
  },
  rotateButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#334155',
    paddingVertical: 10,
    borderRadius: 12,
    gap: 6,
  },
  rotateButtonText: {
    color: '#F1F5F9',
    fontSize: 13,
    fontWeight: '600',
  },
  rotationBadge: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#0F172A',
    minWidth: 52,
    alignItems: 'center',
  },
  rotationBadgeText: {
    color: Colors.primaryMedium,
    fontSize: 13,
    fontWeight: '700',
  },
  confirmButton: {
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmButtonDisabled: {
    opacity: 0.7,
  },
  confirmButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});

export default ImageCropRotateModal;
