/**
 * Pokédex — Expo Router entry screen
 * ------------------------------------------------------------------
 * A single-file, fully-typed React Native (Expo) Pokédex.
 *
 * REQUIRED DEPENDENCIES (install before running):
 *   npx expo install @react-native-async-storage/async-storage expo-audio
 *
 * Data source: https://pokeapi.co
 * ------------------------------------------------------------------
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Easing,
  FlatList,
  ListRenderItemInfo,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useColorScheme,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
  type AudioStatus,
} from 'expo-audio';

// ====================================================================
// CONSTANTS
// ====================================================================

const POKEMON_LIST_URL = 'https://pokeapi.co/api/v2/pokemon?limit=151';
const POKEMON_DETAIL_URL = (idOrName: string | number) =>
  `https://pokeapi.co/api/v2/pokemon/${idOrName}`;
const ARTWORK_URL = (id: number) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
const FAVORITES_STORAGE_KEY = '@pokedex/favorites';

const STAT_MAX = 200;
const NUM_COLUMNS = 2;
const SCREEN_WIDTH = Dimensions.get('window').width;
const GRID_PADDING = 12;
const CARD_GAP = 12;
const CARD_WIDTH =
  (SCREEN_WIDTH - GRID_PADDING * 2 - CARD_GAP * (NUM_COLUMNS - 1)) /
  NUM_COLUMNS;

const STAT_LABELS: Record<string, string> = {
  hp: 'HP',
  attack: 'Attack',
  defense: 'Defense',
  'special-attack': 'Sp. Atk',
  'special-defense': 'Sp. Def',
  speed: 'Speed',
};

const TYPE_COLORS: Record<string, string> = {
  fire: '#F08030',
  water: '#6890F0',
  grass: '#78C850',
  electric: '#F8D030',
  psychic: '#F85888',
  ice: '#98D8D8',
  rock: '#B8A038',
  ground: '#E0C068',
  fighting: '#C03028',
  poison: '#A040A0',
  bug: '#A8B820',
  flying: '#89AAE3',
  ghost: '#705898',
  dragon: '#7038F8',
  dark: '#4F4640',
  steel: '#B8B8D0',
  fairy: '#EE99AC',
  normal: '#A8A878',
};

// ====================================================================
// THEME
// ====================================================================

interface ThemeColors {
  background: string;
  headerBg: string;
  headerText: string;
  cardBg: string;
  searchBg: string;
  searchText: string;
  searchPlaceholder: string;
  text: string;
  subtext: string;
  border: string;
  modalBg: string;
  statTrack: string;
  danger: string;
  favorite: string;
  shadow: string;
}

const LIGHT_THEME: ThemeColors = {
  background: '#F2F2F7',
  headerBg: '#E3350D',
  headerText: '#FFFFFF',
  cardBg: '#FFFFFF',
  searchBg: '#FFFFFF',
  searchText: '#1C1C1E',
  searchPlaceholder: '#8E8E93',
  text: '#1C1C1E',
  subtext: '#6B6B70',
  border: '#E5E5EA',
  modalBg: '#FFFFFF',
  statTrack: '#E5E5EA',
  danger: '#D64545',
  favorite: '#E3350D',
  shadow: '#000000',
};

const DARK_THEME: ThemeColors = {
  background: '#0F0F12',
  headerBg: '#B8271A',
  headerText: '#FFFFFF',
  cardBg: '#1C1C1E',
  searchBg: '#2C2C2E',
  searchText: '#F2F2F7',
  searchPlaceholder: '#8E8E93',
  text: '#F2F2F7',
  subtext: '#A0A0A5',
  border: '#2C2C2E',
  modalBg: '#1C1C1E',
  statTrack: '#3A3A3C',
  danger: '#FF6B6B',
  favorite: '#FF6B6B',
  shadow: '#000000',
};

// ====================================================================
// TYPES / INTERFACES
// ====================================================================

interface NamedApiResource {
  name: string;
  url: string;
}

interface PokemonListResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: NamedApiResource[];
}

interface PokemonListItem {
  id: number;
  name: string;
  artworkUrl: string;
}

interface PokemonTypeSlot {
  slot: number;
  type: NamedApiResource;
}

interface PokemonAbilitySlot {
  ability: NamedApiResource;
  is_hidden: boolean;
  slot: number;
}

interface PokemonStatSlot {
  base_stat: number;
  effort: number;
  stat: NamedApiResource;
}

interface PokemonCries {
  latest?: string;
  legacy?: string;
}

interface PokemonSprites {
  other?: {
    ['official-artwork']?: {
      front_default: string | null;
    };
  };
}

interface PokemonDetail {
  id: number;
  name: string;
  height: number; // decimetres
  weight: number; // hectograms
  base_experience: number | null;
  types: PokemonTypeSlot[];
  abilities: PokemonAbilitySlot[];
  stats: PokemonStatSlot[];
  sprites: PokemonSprites;
  cries?: PokemonCries;
}

type FetchStatus = 'idle' | 'loading' | 'success' | 'error';

// ====================================================================
// HELPER FUNCTIONS
// ====================================================================

/** Extracts the numeric Pokémon id from a PokeAPI resource URL. */
function extractIdFromUrl(url: string): number {
  const segments = url.split('/').filter(Boolean);
  const idSegment = segments[segments.length - 1];
  return Number(idSegment);
}

/** Capitalizes the first letter of a string (e.g. "pikachu" -> "Pikachu"). */
function capitalize(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Formats a Pokédex number with zero padding (e.g. 1 -> "#001"). */
function formatPokedexNumber(id: number): string {
  return `#${String(id).padStart(3, '0')}`;
}

/** Converts decimetres (PokeAPI height unit) to a meters string. */
function formatHeight(decimetres: number): string {
  return `${(decimetres / 10).toFixed(1)} m`;
}

/** Converts hectograms (PokeAPI weight unit) to a kilograms string. */
function formatWeight(hectograms: number): string {
  return `${(hectograms / 10).toFixed(1)} kg`;
}

/** Replaces hyphens with spaces and capitalizes each word (e.g. "sand-veil" -> "Sand Veil"). */
function formatLabel(value: string): string {
  return value
    .split('-')
    .map((word) => capitalize(word))
    .join(' ');
}

/** Returns the background color associated with a Pokémon type. */
function getTypeColor(typeName: string): string {
  return TYPE_COLORS[typeName] ?? '#777777';
}

/** Clamps a stat value into a 0-100 percentage relative to STAT_MAX. */
function statToPercent(value: number): number {
  return Math.max(4, Math.min(100, (value / STAT_MAX) * 100));
}

// ====================================================================
// CUSTOM HOOK: useFavorites
// ====================================================================

interface UseFavoritesResult {
  favorites: Set<number>;
  isFavorite: (id: number) => boolean;
  toggleFavorite: (id: number) => void;
  isLoaded: boolean;
}

function useFavorites(): UseFavoritesResult {
  const [favorites, setFavorites] = useState<Set<number>>(new Set());
  const [isLoaded, setIsLoaded] = useState<boolean>(false);

  useEffect(() => {
    let isMounted = true;

    const loadFavorites = async (): Promise<void> => {
      try {
        const stored = await AsyncStorage.getItem(FAVORITES_STORAGE_KEY);
        if (stored && isMounted) {
          const parsed: number[] = JSON.parse(stored);
          setFavorites(new Set(parsed));
        }
      } catch {
        // If storage fails, favorites simply start empty.
      } finally {
        if (isMounted) setIsLoaded(true);
      }
    };

    loadFavorites();

    return () => {
      isMounted = false;
    };
  }, []);

  const persist = useCallback(async (next: Set<number>): Promise<void> => {
    try {
      await AsyncStorage.setItem(
        FAVORITES_STORAGE_KEY,
        JSON.stringify(Array.from(next))
      );
    } catch {
      // Silently ignore persistence errors; in-memory state still works.
    }
  }, []);

  const toggleFavorite = useCallback(
    (id: number): void => {
      setFavorites((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const isFavorite = useCallback(
    (id: number): boolean => favorites.has(id),
    [favorites]
  );

  return { favorites, isFavorite, toggleFavorite, isLoaded };
}

// ====================================================================
// COMPONENT: SearchBar
// ====================================================================

interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  theme: ThemeColors;
}

const SearchBar: React.FC<SearchBarProps> = React.memo(
  ({ value, onChangeText, theme }) => {
    return (
      <View
        style={[
          styles.searchContainer,
          { backgroundColor: theme.searchBg, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.searchIcon, { color: theme.searchPlaceholder }]}>
          🔍
        </Text>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder="Search Pokémon..."
          placeholderTextColor={theme.searchPlaceholder}
          style={[styles.searchInput, { color: theme.searchText }]}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
      </View>
    );
  }
);
SearchBar.displayName = 'SearchBar';

// ====================================================================
// COMPONENT: TypeBadge
// ====================================================================

interface TypeBadgeProps {
  typeName: string;
}

const TypeBadge: React.FC<TypeBadgeProps> = React.memo(({ typeName }) => {
  const color = getTypeColor(typeName);
  return (
    <View style={[styles.typeBadge, { backgroundColor: color }]}>
      <Text style={styles.typeBadgeText}>{formatLabel(typeName)}</Text>
    </View>
  );
});
TypeBadge.displayName = 'TypeBadge';

// ====================================================================
// COMPONENT: StatRow
// ====================================================================

interface StatRowProps {
  label: string;
  value: number;
  theme: ThemeColors;
  barColor: string;
}

const StatRow: React.FC<StatRowProps> = React.memo(
  ({ label, value, theme, barColor }) => {
    const widthAnim = useRef(new Animated.Value(0)).current;
    const percent = statToPercent(value);

    useEffect(() => {
      Animated.timing(widthAnim, {
        toValue: percent,
        duration: 700,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    }, [percent, widthAnim]);

    const widthInterpolated = widthAnim.interpolate({
      inputRange: [0, 100],
      outputRange: ['0%', '100%'],
    });

    return (
      <View style={styles.statRow}>
        <Text style={[styles.statLabel, { color: theme.subtext }]}>
          {label}
        </Text>
        <Text style={[styles.statValue, { color: theme.text }]}>{value}</Text>
        <View
          style={[styles.statTrack, { backgroundColor: theme.statTrack }]}
        >
          <Animated.View
            style={[
              styles.statFill,
              { width: widthInterpolated, backgroundColor: barColor },
            ]}
          />
        </View>
      </View>
    );
  }
);
StatRow.displayName = 'StatRow';

// ====================================================================
// COMPONENT: PokemonCard
// ====================================================================

interface PokemonCardProps {
  item: PokemonListItem;
  isFavorite: boolean;
  onPress: (item: PokemonListItem) => void;
  onToggleFavorite: (id: number) => void;
  theme: ThemeColors;
}

const PokemonCard: React.FC<PokemonCardProps> = React.memo(
  ({ item, isFavorite, onPress, onToggleFavorite, theme }) => {
    const scaleAnim = useRef(new Animated.Value(1)).current;

    const handlePressIn = useCallback((): void => {
      Animated.spring(scaleAnim, {
        toValue: 0.94,
        useNativeDriver: true,
        speed: 40,
        bounciness: 6,
      }).start();
    }, [scaleAnim]);

    const handlePressOut = useCallback((): void => {
      Animated.spring(scaleAnim, {
        toValue: 1,
        useNativeDriver: true,
        speed: 40,
        bounciness: 6,
      }).start();
    }, [scaleAnim]);

    const handlePress = useCallback((): void => {
      onPress(item);
    }, [item, onPress]);

    const handleFavoritePress = useCallback((): void => {
      onToggleFavorite(item.id);
    }, [item.id, onToggleFavorite]);

    return (
      <Animated.View
        style={[styles.cardWrapper, { transform: [{ scale: scaleAnim }] }]}
      >
        <Pressable
          onPress={handlePress}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          style={[
            styles.card,
            { backgroundColor: theme.cardBg, shadowColor: theme.shadow },
          ]}
        >
          <TouchableOpacity
            style={styles.favoriteButton}
            onPress={handleFavoritePress}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text
              style={[
                styles.favoriteIcon,
                { color: isFavorite ? theme.favorite : theme.border },
              ]}
            >
              {isFavorite ? '♥' : '♡'}
            </Text>
          </TouchableOpacity>

          <Animated.Image
            source={{ uri: item.artworkUrl }}
            style={styles.cardImage}
            resizeMode="contain"
          />
          <Text style={[styles.cardNumber, { color: theme.subtext }]}>
            {formatPokedexNumber(item.id)}
          </Text>
          <Text style={[styles.cardName, { color: theme.text }]}>
            {capitalize(item.name)}
          </Text>
        </Pressable>
      </Animated.View>
    );
  }
);
PokemonCard.displayName = 'PokemonCard';

// ====================================================================
// COMPONENT: PokemonDetailModal
// ====================================================================

interface PokemonDetailModalProps {
  visible: boolean;
  pokemonId: number | null;
  onClose: () => void;
  theme: ThemeColors;
  isFavorite: boolean;
  onToggleFavorite: (id: number) => void;
}

const PokemonDetailModal: React.FC<PokemonDetailModalProps> = ({
  visible,
  pokemonId,
  onClose,
  theme,
  isFavorite,
  onToggleFavorite,
}) => {
  const [detail, setDetail] = useState<PokemonDetail | null>(null);
  const [status, setStatus] = useState<FetchStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isPlayingCry, setIsPlayingCry] = useState<boolean>(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const imageScaleAnim = useRef(new Animated.Value(0.8)).current;
  const playerRef = useRef<AudioPlayer | null>(null);

  // Fetch detail whenever a new pokemonId is selected.
  useEffect(() => {
    if (!visible || pokemonId === null) return;

    let isCancelled = false;

    const fetchDetail = async (): Promise<void> => {
      setStatus('loading');
      setErrorMessage('');
      try {
        const response = await fetch(POKEMON_DETAIL_URL(pokemonId));
        if (!response.ok) {
          throw new Error(`Request failed with status ${response.status}`);
        }
        const data: PokemonDetail = await response.json();
        if (!isCancelled) {
          setDetail(data);
          setStatus('success');
        }
      } catch (error) {
        if (!isCancelled) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : 'Failed to load Pokémon details.'
          );
          setStatus('error');
        }
      }
    };

    fetchDetail();

    return () => {
      isCancelled = true;
    };
  }, [visible, pokemonId]);

  // Fade + scale animation when the modal opens.
  useEffect(() => {
    if (visible) {
      fadeAnim.setValue(0);
      imageScaleAnim.setValue(0.8);
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, fadeAnim, imageScaleAnim]);

  useEffect(() => {
    if (status === 'success') {
      Animated.spring(imageScaleAnim, {
        toValue: 1,
        useNativeDriver: true,
        speed: 14,
        bounciness: 8,
      }).start();
    }
  }, [status, imageScaleAnim]);

  // Clean up any loaded player when the modal closes or unmounts.
  useEffect(() => {
    return () => {
      playerRef.current?.remove();
      playerRef.current = null;
    };
  }, [pokemonId]);

  const handleClose = useCallback((): void => {
    setDetail(null);
    setStatus('idle');
    onClose();
  }, [onClose]);

  const handlePlayCry = useCallback(async (): Promise<void> => {
    const cryUrl = detail?.cries?.latest ?? detail?.cries?.legacy;
    if (!cryUrl || isPlayingCry) return;

    try {
      setIsPlayingCry(true);
      await setAudioModeAsync({ playsInSilentMode: true });

      // Release any previous player before creating a new one.
      playerRef.current?.remove();

      const player = createAudioPlayer({ uri: cryUrl });
      playerRef.current = player;

      player.addListener('playbackStatusUpdate', (playbackStatus: AudioStatus) => {
        if (playbackStatus.didJustFinish) {
          setIsPlayingCry(false);
          player.remove();
          if (playerRef.current === player) {
            playerRef.current = null;
          }
        }
      });

      player.play();
    } catch {
      setIsPlayingCry(false);
    }
  }, [detail, isPlayingCry]);

  const handleFavoriteToggle = useCallback((): void => {
    if (pokemonId !== null) onToggleFavorite(pokemonId);
  }, [pokemonId, onToggleFavorite]);

  const artworkUrl = useMemo(() => {
    if (!detail) return pokemonId ? ARTWORK_URL(pokemonId) : '';
    return (
      detail.sprites.other?.['official-artwork']?.front_default ??
      ARTWORK_URL(detail.id)
    );
  }, [detail, pokemonId]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <Animated.View style={[styles.modalOverlay, { opacity: fadeAnim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        <View
          style={[styles.modalContent, { backgroundColor: theme.modalBg }]}
        >
          <TouchableOpacity
            style={styles.modalCloseButton}
            onPress={handleClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text style={[styles.modalCloseText, { color: theme.subtext }]}>
              ✕
            </Text>
          </TouchableOpacity>

          {status === 'loading' && (
            <View style={styles.modalCenter}>
              <ActivityIndicator size="large" color={theme.headerBg} />
              <Text style={[styles.loadingText, { color: theme.subtext }]}>
                Loading Pokémon...
              </Text>
            </View>
          )}

          {status === 'error' && (
            <View style={styles.modalCenter}>
              <Text style={[styles.errorText, { color: theme.danger }]}>
                {errorMessage || 'Something went wrong.'}
              </Text>
            </View>
          )}

          {status === 'success' && detail && (
            <FlatList
              data={[detail]}
              keyExtractor={(d) => String(d.id)}
              showsVerticalScrollIndicator={false}
              renderItem={() => (
                <View>
                  <View style={styles.modalHeaderRow}>
                    <Text
                      style={[styles.modalNumber, { color: theme.subtext }]}
                    >
                      {formatPokedexNumber(detail.id)}
                    </Text>
                    <TouchableOpacity
                      onPress={handleFavoriteToggle}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text
                        style={[
                          styles.favoriteIconLarge,
                          {
                            color: isFavorite
                              ? theme.favorite
                              : theme.border,
                          },
                        ]}
                      >
                        {isFavorite ? '♥' : '♡'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <Animated.Image
                    source={{ uri: artworkUrl }}
                    style={[
                      styles.modalImage,
                      { transform: [{ scale: imageScaleAnim }] },
                    ]}
                    resizeMode="contain"
                  />

                  <Text style={[styles.modalName, { color: theme.text }]}>
                    {capitalize(detail.name)}
                  </Text>

                  <View style={styles.typeBadgeRow}>
                    {detail.types.map((t) => (
                      <TypeBadge key={t.type.name} typeName={t.type.name} />
                    ))}
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.cryButton,
                      { borderColor: theme.headerBg },
                    ]}
                    onPress={handlePlayCry}
                    disabled={isPlayingCry || !detail.cries?.latest}
                  >
                    <Text
                      style={[styles.cryButtonText, { color: theme.headerBg }]}
                    >
                      {isPlayingCry ? '🔊 Playing...' : '🔊 Play Cry'}
                    </Text>
                  </TouchableOpacity>

                  <View style={styles.infoGrid}>
                    <View style={styles.infoCell}>
                      <Text
                        style={[styles.infoLabel, { color: theme.subtext }]}
                      >
                        Height
                      </Text>
                      <Text style={[styles.infoValue, { color: theme.text }]}>
                        {formatHeight(detail.height)}
                      </Text>
                    </View>
                    <View style={styles.infoCell}>
                      <Text
                        style={[styles.infoLabel, { color: theme.subtext }]}
                      >
                        Weight
                      </Text>
                      <Text style={[styles.infoValue, { color: theme.text }]}>
                        {formatWeight(detail.weight)}
                      </Text>
                    </View>
                    <View style={styles.infoCell}>
                      <Text
                        style={[styles.infoLabel, { color: theme.subtext }]}
                      >
                        Base Exp.
                      </Text>
                      <Text style={[styles.infoValue, { color: theme.text }]}>
                        {detail.base_experience ?? '—'}
                      </Text>
                    </View>
                  </View>

                  <Text style={[styles.sectionTitle, { color: theme.text }]}>
                    Abilities
                  </Text>
                  <View style={styles.abilitiesRow}>
                    {detail.abilities.map((a) => (
                      <View
                        key={a.ability.name}
                        style={[
                          styles.abilityChip,
                          { borderColor: theme.border },
                        ]}
                      >
                        <Text
                          style={[styles.abilityText, { color: theme.text }]}
                        >
                          {formatLabel(a.ability.name)}
                          {a.is_hidden ? ' (Hidden)' : ''}
                        </Text>
                      </View>
                    ))}
                  </View>

                  <Text style={[styles.sectionTitle, { color: theme.text }]}>
                    Base Stats
                  </Text>
                  <View style={styles.statsContainer}>
                    {detail.stats.map((s) => (
                      <StatRow
                        key={s.stat.name}
                        label={STAT_LABELS[s.stat.name] ?? s.stat.name}
                        value={s.base_stat}
                        theme={theme}
                        barColor={
                          detail.types[0]
                            ? getTypeColor(detail.types[0].type.name)
                            : theme.headerBg
                        }
                      />
                    ))}
                  </View>
                </View>
              )}
            />
          )}
        </View>
      </Animated.View>
    </Modal>
  );
};

// ====================================================================
// MAIN SCREEN COMPONENT
// ====================================================================

export default function Index(): React.JSX.Element {
  const colorScheme = useColorScheme();
  const theme = colorScheme === 'dark' ? DARK_THEME : LIGHT_THEME;

  const [pokemonList, setPokemonList] = useState<PokemonListItem[]>([]);
  const [status, setStatus] = useState<FetchStatus>('loading');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [selectedPokemonId, setSelectedPokemonId] = useState<number | null>(
    null
  );
  const [isModalVisible, setIsModalVisible] = useState<boolean>(false);

  const { isFavorite, toggleFavorite } = useFavorites();

  const loadPokemonList = useCallback(async (): Promise<void> => {
    try {
      setStatus('loading');
      setErrorMessage('');
      const response = await fetch(POKEMON_LIST_URL);
      if (!response.ok) {
        throw new Error(`Request failed with status ${response.status}`);
      }
      const data: PokemonListResponse = await response.json();
      const mapped: PokemonListItem[] = data.results.map((entry) => {
        const id = extractIdFromUrl(entry.url);
        return {
          id,
          name: entry.name,
          artworkUrl: ARTWORK_URL(id),
        };
      });
      setPokemonList(mapped);
      setStatus('success');
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Failed to load the Pokédex. Please try again.'
      );
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    loadPokemonList();
  }, [loadPokemonList]);

  const handleRefresh = useCallback(async (): Promise<void> => {
    setIsRefreshing(true);
    await loadPokemonList();
    setIsRefreshing(false);
  }, [loadPokemonList]);

  const handleCardPress = useCallback((item: PokemonListItem): void => {
    setSelectedPokemonId(item.id);
    setIsModalVisible(true);
  }, []);

  const handleCloseModal = useCallback((): void => {
    setIsModalVisible(false);
    setSelectedPokemonId(null);
  }, []);

  const filteredList = useMemo((): PokemonListItem[] => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return pokemonList;
    return pokemonList.filter((p) => p.name.toLowerCase().includes(query));
  }, [pokemonList, searchQuery]);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<PokemonListItem>): React.JSX.Element => (
      <PokemonCard
        item={item}
        isFavorite={isFavorite(item.id)}
        onPress={handleCardPress}
        onToggleFavorite={toggleFavorite}
        theme={theme}
      />
    ),
    [isFavorite, handleCardPress, toggleFavorite, theme]
  );

  const keyExtractor = useCallback(
    (item: PokemonListItem): string => String(item.id),
    []
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar
        barStyle="light-content"
        backgroundColor={theme.headerBg}
      />

      <View style={[styles.header, { backgroundColor: theme.headerBg }]}>
        <Text style={styles.headerTitle}>Pokédex</Text>
        <Text style={styles.headerSubtitle}>
          Gotta search &apos;em all — {pokemonList.length} Pokémon
        </Text>
      </View>

      <View style={styles.searchWrapper}>
        <SearchBar
          value={searchQuery}
          onChangeText={setSearchQuery}
          theme={theme}
        />
      </View>

      {status === 'loading' && (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={theme.headerBg} />
          <Text style={[styles.loadingText, { color: theme.subtext }]}>
            Loading Pokémon...
          </Text>
        </View>
      )}

      {status === 'error' && (
        <View style={styles.centerContainer}>
          <Text style={[styles.errorText, { color: theme.danger }]}>
            {errorMessage}
          </Text>
          <TouchableOpacity
            style={[styles.retryButton, { backgroundColor: theme.headerBg }]}
            onPress={loadPokemonList}
          >
            <Text style={styles.retryButtonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      )}

      {status === 'success' && (
        <FlatList
          data={filteredList}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          numColumns={NUM_COLUMNS}
          contentContainerStyle={styles.gridContent}
          columnWrapperStyle={styles.gridRow}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              tintColor={theme.headerBg}
              colors={[theme.headerBg]}
            />
          }
          ListEmptyComponent={
            <View style={styles.centerContainer}>
              <Text style={[styles.emptyText, { color: theme.subtext }]}>
                No Pokémon match &quot;{searchQuery}&quot;
              </Text>
            </View>
          }
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          removeClippedSubviews={Platform.OS !== 'web'}
        />
      )}

      <PokemonDetailModal
        visible={isModalVisible}
        pokemonId={selectedPokemonId}
        onClose={handleCloseModal}
        theme={theme}
        isFavorite={
          selectedPokemonId !== null ? isFavorite(selectedPokemonId) : false
        }
        onToggleFavorite={toggleFavorite}
      />
    </View>
  );
}

// ====================================================================
// STYLES
// ====================================================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingTop: Platform.OS === 'ios' ? 56 : 32,
    paddingBottom: 20,
    paddingHorizontal: GRID_PADDING,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  headerTitle: {
    fontSize: 30,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  headerSubtitle: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.85)',
    marginTop: 4,
    fontWeight: '500',
  },
  searchWrapper: {
    paddingHorizontal: GRID_PADDING,
    marginTop: -20,
    marginBottom: 8,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    paddingHorizontal: 14,
    height: 46,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
  },
  searchIcon: {
    fontSize: 16,
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    height: '100%',
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    fontWeight: '500',
  },
  errorText: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 16,
    paddingVertical: 10,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  emptyText: {
    fontSize: 14,
    fontWeight: '500',
  },
  gridContent: {
    paddingHorizontal: GRID_PADDING,
    paddingBottom: 24,
    paddingTop: 4,
  },
  gridRow: {
    justifyContent: 'space-between',
  },
  cardWrapper: {
    width: CARD_WIDTH,
    marginBottom: CARD_GAP,
  },
  card: {
    borderRadius: 20,
    padding: 12,
    alignItems: 'center',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 4,
  },
  favoriteButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    zIndex: 2,
  },
  favoriteIcon: {
    fontSize: 22,
  },
  favoriteIconLarge: {
    fontSize: 28,
  },
  cardImage: {
    width: CARD_WIDTH - 40,
    height: CARD_WIDTH - 40,
  },
  cardNumber: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  cardName: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 2,
  },
  typeBadge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    marginRight: 8,
    marginBottom: 8,
  },
  typeBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    maxHeight: '88%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
  },
  modalCloseButton: {
    alignSelf: 'flex-end',
    marginBottom: 4,
  },
  modalCloseText: {
    fontSize: 20,
    fontWeight: '600',
  },
  modalCenter: {
    paddingVertical: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalNumber: {
    fontSize: 16,
    fontWeight: '700',
  },
  modalImage: {
    width: '100%',
    height: 200,
    alignSelf: 'center',
  },
  modalName: {
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 4,
  },
  typeBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    flexWrap: 'wrap',
    marginTop: 10,
  },
  cryButton: {
    alignSelf: 'center',
    marginTop: 14,
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  cryButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  infoGrid: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 20,
  },
  infoCell: {
    alignItems: 'center',
  },
  infoLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  infoValue: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    marginTop: 24,
    marginBottom: 10,
  },
  abilitiesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  abilityChip: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 8,
    marginBottom: 8,
  },
  abilityText: {
    fontSize: 13,
    fontWeight: '600',
  },
  statsContainer: {
    marginBottom: 8,
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  statLabel: {
    width: 64,
    fontSize: 12,
    fontWeight: '600',
  },
  statValue: {
    width: 32,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'right',
    marginRight: 8,
  },
  statTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  statFill: {
    height: '100%',
    borderRadius: 4,
  },
});