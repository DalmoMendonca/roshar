// Bio field mappings
const BIO_FIELDS = [
    'appearance', 'background', 'personality', 'affiliations',
    'catchphrase', 'languageQuirks', 'superstitions', 'diet',
    'secrets', 'characterFlaws', 'whatExcites', 'dynamicGoals',
    'mostWant', 'wontDo'
];

// History tracking for bio fields
const fieldHistory = {};

// Initialize history for each bio field
BIO_FIELDS.forEach(field => {
    fieldHistory[field] = [];
});

// Robust JSON parsing function for AI responses
function parseAIResponse(outputText) {
    if (!outputText || typeof outputText !== 'string') {
        throw new Error('Invalid output text');
    }

    // Clean up the text
    let cleanText = outputText.trim();

    // Remove markdown code blocks if present
    cleanText = cleanText.replace(/^```json\s*/, '').replace(/\s*```$/, '');
    cleanText = cleanText.replace(/^```\s*/, '').replace(/\s*```$/, '');

    // Try multiple parsing strategies
    const strategies = [
        // Strategy 1: Direct JSON.parse
        () => JSON.parse(cleanText),

        // Strategy 2: Fix common escape issues
        () => {
            let fixed = cleanText
                .replace(/\\"/g, '\u0022')  // Replace \" with unicode quote
                .replace(/\\n/g, '\\n')     // Keep newlines escaped
                .replace(/\\t/g, '\\t');    // Keep tabs escaped
            return JSON.parse(fixed);
        },

        // Strategy 3: Replace problematic quotes in dialogue
        () => {
            let fixed = cleanText.replace(
                /"([^"]*\\[^"]*[^"]*?)"/g,
                (match, content) => {
                    // Replace internal quotes with single quotes
                    return '"' + content.replace(/\\"/g, "'").replace(/"/g, "'") + '"';
                }
            );
            return JSON.parse(fixed);
        },

        // Strategy 4: Manual quote fixing for catchphrases and dialogue
        () => {
            let fixed = cleanText.replace(
                /"catchphrase":\s*"([^"]*?)\\+"([^"]*?)"/g,
                '"catchphrase": "$1\'$2"'
            );
            return JSON.parse(fixed);
        }
    ];

    // Try each strategy
    for (let i = 0; i < strategies.length; i++) {
        try {
            const result = strategies[i]();
            console.log('JSON parsing succeeded with strategy ' + (i + 1));
            return result;
        } catch (error) {
            console.log('Strategy ' + (i + 1) + ' failed:', error.message);
            if (i === strategies.length - 1) {
                // Last strategy failed, log the problematic text
                console.error('All parsing strategies failed. Raw text:', cleanText);
                throw new Error(`JSON parsing failed after ${strategies.length} attempts: ${error.message}`);
            }
        }
    }
}

// DOM elements
const generateBioBtn = document.getElementById('generateBio');
const generateImageBtn = document.getElementById('generateImage');
const downloadBioBtn = document.getElementById('downloadBio');
const imageContainer = document.getElementById('imageContainer');
const characterImage = document.getElementById('characterImage');
const helpButton = document.getElementById('helpButton');
const helpModal = document.getElementById('helpModal');
const closeModal = document.getElementById('closeModal');
const refineImageBtn = document.getElementById('refineImage');
const imageInstructions = document.getElementById('imageInstructions');
const referenceImage = document.getElementById('referenceImage');

// Track current version index for each field
const currentVersionIndex = {};
BIO_FIELDS.forEach(field => {
    currentVersionIndex[field] = 0;
});

// Event listeners
generateBioBtn.addEventListener('click', generateBio);
generateImageBtn.addEventListener('click', generateImage);
downloadBioBtn.addEventListener('click', downloadBio);
refineImageBtn.addEventListener('click', refineImage);

// Help modal functionality
helpButton.addEventListener('click', () => {
    helpModal.style.display = 'flex';
    document.body.style.overflow = 'hidden'; // Prevent background scrolling
});

closeModal.addEventListener('click', () => {
    helpModal.style.display = 'none';
    document.body.style.overflow = 'auto'; // Restore scrolling
});

// Close modal when clicking outside of it
helpModal.addEventListener('click', (e) => {
    if (e.target === helpModal) {
        helpModal.style.display = 'none';
        document.body.style.overflow = 'auto';
    }
});

// Close modal with Escape key
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && helpModal.style.display === 'flex') {
        helpModal.style.display = 'none';
        document.body.style.overflow = 'auto';
    }
});

// Initialize alignment grid
const alignmentGrid = document.getElementById('alignmentGrid');
const alignmentInput = document.getElementById('alignment');

if (alignmentGrid && alignmentInput) {
    alignmentGrid.addEventListener('click', (e) => {
        const tile = e.target.closest('.alignment-tile');
        if (!tile) return;

        const alignment = tile.dataset.alignment;
        const isSelected = tile.classList.contains('selected');

        // Clear all selections
        alignmentGrid.querySelectorAll('.alignment-tile').forEach(t => {
            t.classList.remove('selected');
        });

        // If it wasn't selected, select it
        if (!isSelected) {
            tile.classList.add('selected');
            alignmentInput.value = alignment;
        } else {
            // If it was selected, unselect it
            alignmentInput.value = '';
        }
    });
}

// Initialize version controls and field tracking
BIO_FIELDS.forEach(field => {
    const element = document.getElementById(field);
    const prevBtn = document.getElementById(`${field}-prev`);
    const nextBtn = document.getElementById(`${field}-next`);

    if (element && prevBtn && nextBtn) {
        // Track user edits to change visual state (no version creation)
        element.addEventListener('input', () => onFieldEdit(field));

        // Version navigation
        prevBtn.addEventListener('click', () => navigateVersion(field, -1));
        nextBtn.addEventListener('click', () => navigateVersion(field, 1));

        // Add modal expansion for textareas
        if (element.tagName === 'TEXTAREA') {
            addModalExpansion(field, element);
        }
    }
});

// Collect all form data
function collectFormData() {
    const formData = {};

    // Character Sheet fields
    const characterSheetFields = [
        'playerName', 'characterName', 'sex', 'level', 'ancestry', 'alignment',
        'strength', 'speed', 'intellect', 'willpower', 'awareness', 'presence',
        'health', 'focus', 'marks', 'liftingCapacity', 'movement', 'recoveryDie',
        'sensesRange', 'conditionsInjuries', 'expertises', 'talents',
        'weapons', 'armorEquipment', 'connections'
    ];

    characterSheetFields.forEach(field => {
        const element = document.getElementById(field);
        formData[field] = element ? element.value : '';
    });

    // Character Bio fields
    BIO_FIELDS.forEach(field => {
        const element = document.getElementById(field);
        formData[field] = element ? element.value : '';
    });

    return formData;
}

// Upload the Welcome to Roshar PDF (the only one under 32MB limit)
// Note: Using pre-uploaded file ID to avoid repeated uploads

// Mobile browser state management
let isAppVisible = true;
let generationInProgress = false;
let currentGenerationAbortController = null;

// Handle mobile app switching
document.addEventListener('visibilitychange', () => {
    isAppVisible = !document.hidden;

    if (!isAppVisible && generationInProgress) {
        console.log('⚠️ App backgrounded during generation - maintaining connection...');
        // Show warning to user
        const progressText = document.querySelector('.progress-text');
        if (progressText) {
            progressText.textContent = '⚠️ Keep app open - generation continues in background';
        }
    } else if (isAppVisible && generationInProgress) {
        console.log('✅ App foregrounded - generation continuing...');
        const progressText = document.querySelector('.progress-text');
        if (progressText) {
            progressText.textContent = 'AI Agent researching - generation resumed';
        }
    }
});

// Prevent mobile browser from sleeping during generation
let wakeLock = null;
async function requestWakeLock() {
    try {
        if ('wakeLock' in navigator) {
            wakeLock = await navigator.wakeLock.request('screen');
            console.log('🔒 Screen wake lock acquired');
        }
    } catch (err) {
        console.log('Wake lock not supported or failed:', err);
    }
}

async function releaseWakeLock() {
    if (wakeLock) {
        try {
            await wakeLock.release();
            wakeLock = null;
            console.log('🔓 Screen wake lock released');
        } catch (err) {
            console.log('Wake lock release failed:', err);
        }
    }
}

// AI is paused while exposed provider credentials are rotated and a restricted server backend is prepared.
async function generateBio() { alert('AI generation is temporarily unavailable for security maintenance. Manual character editing and PDF export remain available.'); }

// Create enhanced input for agentic bio generation using Responses API format
function createEnhancedBioInput(formData, pdfFileIds) {
    const content = [
        {
            type: "input_text",
            text: `You are an expert Stormlight Archive character creation agent. Research the knowledge base thoroughly to create an authentic, detailed Level 1 character bio for the STONEWALKERS ADVENTURE campaign based on the following information:

🎲 STONEWALKERS ADVENTURE CHARACTER REQUEST:
⚠️ IMPORTANT: This is a Level 1 character for the pre-everstorm timeline. The everstorm has NOT happened yet. Characters have no stormlight experience or spren bonds.

CHARACTER SHEET:
Player Name: ${formData.playerName || 'Not specified'}
Character Name: ${formData.characterName || 'Not specified'}
Sex: ${formData.sex || 'Not specified'}
Level: ${formData.level || 'Not specified'}
Ancestry: ${formData.ancestry || 'Not specified'}
Alignment: ${formData.alignment || 'Not specified'}

Attributes:
- Strength: ${formData.strength || 'Not specified'}
- Speed: ${formData.speed || 'Not specified'}
- Intellect: ${formData.intellect || 'Not specified'}
- Willpower: ${formData.willpower || 'Not specified'}
- Awareness: ${formData.awareness || 'Not specified'}
- Presence: ${formData.presence || 'Not specified'}

Stats:
- Health: ${formData.health || 'Not specified'}
- Focus: ${formData.focus || 'Not specified'}
- Marks: ${formData.marks || 'Not specified'}
- Lifting Capacity: ${formData.liftingCapacity || 'Not specified'}
- Movement: ${formData.movement || 'Not specified'}
- Recovery Die: ${formData.recoveryDie || 'Not specified'}
- Senses Range: ${formData.sensesRange || 'Not specified'}

Other Details:
- Conditions & Injuries: ${formData.conditionsInjuries || 'None specified'}
- Expertises: ${formData.expertises || 'Not specified'}
- Talents: ${formData.talents || 'Not specified'}
- Weapons: ${formData.weapons || 'Not specified'}
- Armor & Equipment: ${formData.armorEquipment || 'Not specified'}
- Connections: ${formData.connections || 'Not specified'}

🎭 EXISTING CHARACTER ELEMENTS (enhance/expand these):
- Appearance: ${formData.appearance || 'Research and generate based on ancestry/region and Character Sheet details.'}
- Background: ${formData.background || 'Research cultural background and create detailed history, at least 2 paragraphs long'}
- Personality: ${formData.personality || 'Generate based on cultural norms and personal experiences'}
- Affiliations: ${formData.affiliations || 'Research relevant organizations and create connections'}
- Catchphrase: ${formData.catchphrase || 'Create culturally appropriate saying'}
- Language Quirks: ${formData.languageQuirks || 'Research regional speech patterns'}
- Superstitions: ${formData.superstitions || 'Research cultural beliefs and practices'}
- Diet: ${formData.diet || 'Research regional food culture and preferences'}
- Secrets: ${formData.secrets || 'Create meaningful secrets tied to world lore'}
- Character Flaws: ${formData.characterFlaws || 'Generate flaws that create story potential'}
- What Excites: ${formData.whatExcites || 'Connect to broader world themes and conflicts'}
- Dynamic Goals: ${formData.dynamicGoals || 'Create goals that can evolve with campaign'}
- Most Want: ${formData.mostWant || 'Generate desires reflecting cultural values'}
- Won't Do: ${formData.wontDo || 'Create moral boundaries based on background'}

🔍 RESEARCH INSTRUCTIONS:
1. If ancestry is specified, research that culture's customs, appearance, and social norms
2. If no ancestry is given, research various Rosharan cultures and select an appropriate one
3. Look up relevant geographical regions, their characteristics, and how they shape inhabitants
4. Research historical events, conflicts, and social issues that could inform the character's background (PRE-EVERSTORM)
5. Find examples of naming conventions, cultural practices, and typical occupations for Level 1 adventurers
6. Search for information about relevant organizations, religions, or social groups
7. If alignment is specified, ensure character traits, motivations, and moral choices reflect that alignment
8. Remember this character is just starting their adventure - no stormlight powers or spren bonds
9. Use all research to create a character that feels authentically part of the traditional Stormlight Archive world

Generate a comprehensive, research-backed Level 1 character for the Stonewalkers Adventure that demonstrates deep knowledge of pre-everstorm Roshar's cultures, history, and social structures.` }
    ];

    // Add all successfully uploaded PDF files
    if (pdfFileIds && pdfFileIds.length > 0) {
        pdfFileIds.forEach(fileId => {
            content.push({
                type: "input_file",
                file_id: fileId
            });
        });
    }

    return [{
        role: "user",
        content: content
    }];
}

// Handle field edits (visual state only, no version creation)
function onFieldEdit(field) {
    const element = document.getElementById(field);
    if (element) {
        // Remove purple background when user edits
        element.classList.remove('ai-generated');
        element.classList.add('user-edited');
    }
}

// Save AI-generated version with proper original state capture
function saveAIVersionWithOriginal(field, originalValue, aiValue) {
    const history = fieldHistory[field];

    console.log('Saving versions for ' + field + ':', {
        originalValue: '"' + originalValue + '"',
        aiValue: '"' + aiValue + '"',
        historyLength: history.length
    });

    // Always save the original state as version 1 if history is empty
    if (history.length === 0) {
        const version1 = {
            value: originalValue,
            timestamp: new Date(),
            type: originalValue.trim() ? 'user' : 'blank'
        };
        history.push(version1);
        console.log('Added version 1 for ' + field + ':', version1);
    } else {
        // Save original value if it's different from the last saved version
        const lastVersion = history[history.length - 1];
        if (originalValue !== lastVersion.value) {
            const newVersion = {
                value: originalValue,
                timestamp: new Date(),
                type: originalValue.trim() ? 'user' : 'blank'
            };
            history.push(newVersion);
            console.log('Added intermediate version for ' + field + ':', newVersion);
        }
    }

    // Only add AI version if it's different from the last version
    const lastVersion = history[history.length - 1];
    if (aiValue !== lastVersion.value) {
        const aiVersion = {
            value: aiValue,
            timestamp: new Date(),
            type: 'ai'
        };
        history.push(aiVersion);
        console.log('Added AI version for ' + field + ':', aiVersion);
    }

    console.log('Final history for ' + field + ':', history);

    // Update current index to the latest version
    currentVersionIndex[field] = history.length - 1;
    updateVersionControls(field);
}

// Legacy function for backward compatibility
function saveAIVersion(field, value) {
    const element = document.getElementById(field);
    const originalValue = element ? element.value : '';
    saveAIVersionWithOriginal(field, originalValue, value);
}

// Navigate between versions
function navigateVersion(field, direction) {
    const history = fieldHistory[field];
    if (history.length <= 1) return;

    const newIndex = currentVersionIndex[field] + direction;
    if (newIndex >= 0 && newIndex < history.length) {
        currentVersionIndex[field] = newIndex;
        const element = document.getElementById(field);

        // Set value exactly as stored, including empty strings and null
        const storedValue = history[newIndex].value;
        const newValue = storedValue === null || storedValue === undefined ? '' : storedValue;

        console.log('Navigating ' + field + ' to version ' + (newIndex + 1) + ':', {
            storedValue: '"' + storedValue + '"',
            newValue: '"' + newValue + '"',
            type: history[newIndex].type
        });

        // Multiple approaches to ensure the value updates
        element.value = newValue;
        element.setAttribute('value', newValue);

        // Force visual update by triggering multiple events
        element.dispatchEvent(new Event('input', { bubbles: true }));
        element.dispatchEvent(new Event('change', { bubbles: true }));

        // Force DOM update
        requestAnimationFrame(() => {
            element.value = newValue;
            console.log('After requestAnimationFrame, ' + field + ' value is: "' + element.value + '"');
        });

        // Update visual state
        updateFieldVisualState(field, history[newIndex].type);
        updateVersionControls(field);
    }
}

// Update version controls display
function updateVersionControls(field) {
    const history = fieldHistory[field];
    const versionControls = document.getElementById(`${field}-versions`);
    const counter = document.getElementById(`${field}-counter`);
    const prevBtn = document.getElementById(`${field}-prev`);
    const nextBtn = document.getElementById(`${field}-next`);

    if (history.length > 1) {
        versionControls.style.display = 'flex';
        counter.textContent = `${currentVersionIndex[field] + 1}/${history.length}`;

        // Enable/disable navigation buttons
        prevBtn.disabled = currentVersionIndex[field] === 0;
        nextBtn.disabled = currentVersionIndex[field] === history.length - 1;
    } else {
        versionControls.style.display = 'none';
    }
}

// Update visual state of field
function updateFieldVisualState(field, type) {
    const element = document.getElementById(field);

    if (type === 'ai') {
        element.classList.add('ai-generated');
        element.classList.remove('user-edited');
    } else {
        element.classList.remove('ai-generated');
        element.classList.add('user-edited');
    }
}

// Update bio fields with AI-generated content
function updateBioFields(bioData) {
    BIO_FIELDS.forEach(field => {
        if (bioData[field]) {
            const element = document.getElementById(field);

            if (element) {
                // FIRST: Capture the original state before changing anything
                const originalValue = element.value;

                // Save versions in correct order
                saveAIVersionWithOriginal(field, originalValue, bioData[field]);

                // THEN: Update with AI content
                element.value = bioData[field];

                // Update visual state
                updateFieldVisualState(field, 'ai');
            }
        }
    });
}

async function generateImage() { alert('AI image generation is temporarily unavailable for security maintenance.'); }

// Create image generation prompt
function createImagePrompt(formData, additionalInstructions = '', hasReference = false) {
    let prompt = `Generate a detailed D&D-style character portrait of ${formData.characterName || 'a character'} from the world of Roshar (Stormlight Archive). A person with ${formData.sex || 'neutral'} features. The character should be depicted in a fantasy art style similar to D&D character portraits, with rich colors and detailed clothing appropriate to the Roshar setting. The background should suggest the world of Roshar with its unique architecture and environment featuring crystalline formations and storm-carved landscapes. High quality, detailed fantasy art, professional illustration style with vibrant colors and dramatic lighting.
    Appearance: ${formData.appearance}
    `;

    if (additionalInstructions) {
        prompt += ` Additional refining requirements: ${additionalInstructions}`;
    }

    if (hasReference) {
        prompt += ` Make the character's facial features and overall appearance resemble the provided reference image while maintaining the fantasy art style.`;
    }

    return prompt;
}

async function refineImage() { alert('AI image refinement is temporarily unavailable for security maintenance.'); }

// Helper function to convert file to base64
function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => {
            const base64 = reader.result.split(',')[1];
            resolve(base64);
        };
        reader.onerror = error => reject(error);
    });
}

// Download bio as PDF
async function downloadBio() {
    const formData = collectFormData();

    downloadBioBtn.disabled = true;
    downloadBioBtn.textContent = 'Generating PDF...';

    try {
        // Create PDF using jsPDF
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();

        // Set up fonts and colors
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(20);
        doc.setTextColor(44, 90, 160); // Primary color

        // Title
        const title = formData.characterName || 'Character Bio';
        doc.text(title, 105, 20, { align: 'center' });

        // Add character image if available - high quality and properly sized
        let yPosition = 40;
        let imageHeight = 0;
        if (characterImage.src && !characterImage.src.includes('data:')) {
            try {
                // Convert image to base64 for PDF with maximum quality
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                const img = new Image();
                img.crossOrigin = 'anonymous';

                await new Promise((resolve, reject) => {
                    img.onload = () => {
                        // Ultra high quality canvas for crisp PDF images
                        const aspectRatio = img.width / img.height;
                        let canvasWidth = 1200; // Ultra high resolution
                        let canvasHeight = 1200;

                        if (aspectRatio > 1) {
                            canvasHeight = canvasWidth / aspectRatio;
                        } else {
                            canvasWidth = canvasHeight * aspectRatio;
                        }

                        canvas.width = canvasWidth;
                        canvas.height = canvasHeight;

                        // Use high-quality image rendering
                        ctx.imageSmoothingEnabled = true;
                        ctx.imageSmoothingQuality = 'high';
                        ctx.drawImage(img, 0, 0, canvasWidth, canvasHeight);
                        const imageData = canvas.toDataURL('image/png'); // PNG for maximum quality

                        // Larger, properly sized image for professional look
                        const pdfWidth = 80; // Larger size
                        const pdfHeight = 80 / aspectRatio;
                        imageHeight = pdfHeight;

                        doc.addImage(imageData, 'PNG', 20, yPosition, pdfWidth, pdfHeight);
                        resolve();
                    };
                    img.onerror = reject;
                    img.src = characterImage.src;
                });
            } catch (error) {
                console.log('Could not add image to PDF:', error);
            }
        }

        // Character Sheet Section with proper text wrapping around image
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(16);
        doc.setTextColor(139, 69, 19); // Secondary color
        doc.text('Character Sheet', 20, yPosition - 10);
        yPosition += 10;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(0, 0, 0);

        // Text wrapping around image - calculate positions
        const imageWidth = 80;
        const textStartX = imageHeight > 0 ? 20 + imageWidth + 15 : 20; // Start text to right of image with padding
        const textWidth = 190 - imageWidth - 15; // Remaining width for text
        const imageBottomY = yPosition + imageHeight;

        const characterInfo = [
            `Player: ${formData.playerName || 'N/A'}`,
            `Sex: ${formData.sex || 'N/A'}`,
            `Level: ${formData.level || 'N/A'}`,
            `Ancestry: ${formData.ancestry || 'N/A'}`
        ];

        // Place character info next to image if image exists
        const infoStartX = imageHeight > 0 ? textStartX : 20;
        characterInfo.forEach(info => {
            doc.text(info, infoStartX, yPosition);
            yPosition += 6;
        });

        yPosition += 5;

        // Attributes next to image
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.text('Attributes', infoStartX, yPosition);
        yPosition += 8;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);

        const attributes = [
            `Strength: ${formData.strength || 'N/A'}`,
            `Speed: ${formData.speed || 'N/A'}`,
            `Intellect: ${formData.intellect || 'N/A'}`,
            `Willpower: ${formData.willpower || 'N/A'}`,
            `Awareness: ${formData.awareness || 'N/A'}`,
            `Presence: ${formData.presence || 'N/A'}`
        ];

        // Display attributes in single column next to image
        attributes.forEach(attr => {
            doc.text(attr, infoStartX, yPosition);
            yPosition += 6;
        });

        // Ensure we're below the image before continuing
        if (imageHeight > 0) {
            yPosition = Math.max(yPosition, imageBottomY + 10);
        }

        // Other stats in full width below image
        yPosition += 10;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.text('Other Details', 20, yPosition);
        yPosition += 8;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);

        const otherStats = [
            `Health: ${formData.health || 'N/A'}`,
            `Focus: ${formData.focus || 'N/A'}`,
            `Marks: ${formData.marks || 'N/A'}`,
            `Lifting Capacity: ${formData.liftingCapacity || 'N/A'}`,
            `Movement: ${formData.movement || 'N/A'}`,
            `Recovery Die: ${formData.recoveryDie || 'N/A'}`,
            `Senses Range: ${formData.sensesRange || 'N/A'}`,
            `Expertises: ${formData.expertises || 'N/A'}`,
            `Talents: ${formData.talents || 'N/A'}`
        ];

        // Display other stats in two columns
        for (let i = 0; i < otherStats.length; i += 2) {
            doc.text(otherStats[i], 20, yPosition);
            if (otherStats[i + 1]) {
                doc.text(otherStats[i + 1], 110, yPosition);
            }
            yPosition += 6;
        }

        yPosition += 10;

        // Add page break before Character Bio
        doc.addPage();
        yPosition = 20;

        // Character Bio Section
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(16);
        doc.setTextColor(139, 69, 19);
        doc.text('Character Bio', 20, yPosition);
        yPosition += 10;

        // Bio fields
        const bioSections = [
            { label: 'Appearance', value: formData.appearance },
            { label: 'Background', value: formData.background },
            { label: 'Personality', value: formData.personality },
            { label: 'Affiliations', value: formData.affiliations },
            { label: 'Catchphrase', value: formData.catchphrase },
            { label: 'Language Quirks', value: formData.languageQuirks },
            { label: 'Superstitions', value: formData.superstitions },
            { label: 'Diet', value: formData.diet },
            { label: 'Secrets', value: formData.secrets },
            { label: 'Character Flaws', value: formData.characterFlaws },
            { label: 'What Excites', value: formData.whatExcites },
            { label: 'Dynamic Goals', value: formData.dynamicGoals },
            { label: 'Most Want', value: formData.mostWant },
            { label: 'Won\'t Do', value: formData.wontDo }
        ];

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(0, 0, 0);

        bioSections.forEach(section => {
            if (section.value && section.value.trim()) {
                // Check if we need a new page
                if (yPosition > 250) {
                    doc.addPage();
                    yPosition = 20;
                }

                // Section label
                doc.setFont('helvetica', 'bold');
                doc.text(`${section.label}:`, 20, yPosition);
                yPosition += 6;

                // Section content with text wrapping
                doc.setFont('helvetica', 'normal');
                const lines = doc.splitTextToSize(section.value, 170);
                doc.text(lines, 20, yPosition);
                yPosition += lines.length * 5 + 5;
            }
        });

        // Save the PDF
        const fileName = `${formData.characterName || 'Character'}_Bio.pdf`;
        doc.save(fileName);

    } catch (error) {
        console.error('Error generating PDF:', error);
        // Fallback to print dialog
        const bioContent = createBioDocument(formData);
        const printWindow = window.open('', '_blank');
        printWindow.document.write(bioContent);
        printWindow.document.close();
        setTimeout(() => {
            printWindow.print();
        }, 500);
    } finally {
        downloadBioBtn.disabled = false;
        downloadBioBtn.textContent = 'Download Bio';
    }
}

// Create formatted bio document
function createBioDocument(formData) {
    const imageHtml = characterImage.src ?
        `<div class="character-image"><img src="${characterImage.src}" alt="Character Portrait" style="max-width: 300px; border-radius: 10px; margin: 20px auto; display: block;"></div>` : '';

    return `
    <!DOCTYPE html>
    <html>
    <head>
        <title>${formData.characterName || 'Character'} Bio</title>
        <style>
            body { font-family: 'Times New Roman', serif; max-width: 800px; margin: 0 auto; padding: 20px; line-height: 1.6; }
            h1 { color: #2c5aa0; text-align: center; border-bottom: 3px solid #d4af37; padding-bottom: 10px; }
            h2 { color: #8b4513; margin-top: 30px; }
            .section { margin-bottom: 20px; }
            .label { font-weight: bold; color: #2c3e50; }
            .content { margin-left: 20px; margin-bottom: 15px; }
            .character-sheet { background: #f8f9fa; padding: 20px; border-radius: 10px; margin-bottom: 30px; }
            .stats-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
            @media print { body { margin: 0; } }
        </style>
    </head>
    <body>
        <h1>${formData.characterName || 'Character Name'}</h1>
        ${imageHtml}
        
        <div class="character-sheet">
            <h2>Character Sheet</h2>
            <div class="section">
                <div class="label">Player:</div>
                <div class="content">${formData.playerName || 'N/A'}</div>
            </div>
            <div class="section">
                <div class="label">Sex:</div>
                <div class="content">${formData.sex || 'N/A'}</div>
            </div>
            <div class="section">
                <div class="label">Level:</div>
                <div class="content">${formData.level || 'N/A'}</div>
            </div>
            <div class="section">
                <div class="label">Ancestry:</div>
                <div class="content">${formData.ancestry || 'N/A'}</div>
            </div>
            
            <h3>Attributes</h3>
            <div class="stats-grid">
                <div><strong>Strength:</strong> ${formData.strength || 'N/A'}</div>
                <div><strong>Speed:</strong> ${formData.speed || 'N/A'}</div>
                <div><strong>Intellect:</strong> ${formData.intellect || 'N/A'}</div>
                <div><strong>Willpower:</strong> ${formData.willpower || 'N/A'}</div>
                <div><strong>Awareness:</strong> ${formData.awareness || 'N/A'}</div>
                <div><strong>Presence:</strong> ${formData.presence || 'N/A'}</div>
            </div>
        </div>
        
        <h2>Character Bio</h2>
        
        <div class="section">
            <div class="label">Appearance:</div>
            <div class="content">${formData.appearance || 'N/A'}</div>
        </div>
        
        <div class="section">
            <div class="label">Background:</div>
            <div class="content">${formData.background || 'N/A'}</div>
        </div>
        
        <div class="section">
            <div class="label">Personality:</div>
            <div class="content">${formData.personality || 'N/A'}</div>
        </div>
        
        <div class="section">
            <div class="label">Affiliations:</div>
            <div class="content">${formData.affiliations || 'N/A'}</div>
        </div>
        
        <h2>Roleplaying</h2>
        
        <div class="section">
            <div class="label">Catchphrase:</div>
            <div class="content">${formData.catchphrase || 'N/A'}</div>
        </div>
        
        <div class="section">
            <div class="label">Language Quirks:</div>
            <div class="content">${formData.languageQuirks || 'N/A'}</div>
        </div>
        
        <div class="section">
            <div class="label">Superstitions:</div>
            <div class="content">${formData.superstitions || 'N/A'}</div>
        </div>
        
        <div class="section">
            <div class="label">Diet:</div>
            <div class="content">${formData.diet || 'N/A'}</div>
        </div>
        
        <div class="section">
            <div class="label">Secrets:</div>
            <div class="content">${formData.secrets || 'N/A'}</div>
        </div>
        
        <div class="section">
            <div class="label">Character Flaws:</div>
            <div class="content">${formData.characterFlaws || 'N/A'}</div>
        </div>
        
        <div class="section">
            <div class="label">What Excites the Character:</div>
            <div class="content">${formData.whatExcites || 'N/A'}</div>
        </div>
        
        <div class="section">
            <div class="label">Dynamic Character Goals:</div>
            <div class="content">${formData.dynamicGoals || 'N/A'}</div>
        </div>
        
        <div class="section">
            <div class="label">What do I MOST want?:</div>
            <div class="content">${formData.mostWant || 'N/A'}</div>
        </div>
        
        <div class="section">
            <div class="label">What WON'T I do to get what I most want?:</div>
            <div class="content">${formData.wontDo || 'N/A'}</div>
        </div>
    </body>
    </html>`;
}

// Add modal expansion functionality for textareas
function addModalExpansion(field, element) {
    // Create expand button
    const expandBtn = document.createElement('button');
    expandBtn.type = 'button';
    expandBtn.className = 'expand-btn';
    expandBtn.innerHTML = '⤢';
    expandBtn.title = 'Expand to full screen';

    // Insert expand button
    element.parentNode.style.position = 'relative';
    element.parentNode.appendChild(expandBtn);

    expandBtn.addEventListener('click', () => openTextModal(field, element));
}

// Open text editing modal
function openTextModal(field, element) {
    // Create simple modal - just a big textarea with shrink button
    const modal = document.createElement('div');
    modal.className = 'text-modal-overlay';
    modal.innerHTML = `
        <div class="text-modal-content">
            <button class="text-modal-shrink">⤡</button>
            <textarea class="text-modal-textarea">${element.value}</textarea>
        </div>
    `;

    document.body.appendChild(modal);
    document.body.style.overflow = 'hidden';

    const textarea = modal.querySelector('.text-modal-textarea');
    const shrinkBtn = modal.querySelector('.text-modal-shrink');

    // Focus and position cursor at end
    setTimeout(() => {
        textarea.focus();
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    }, 100);

    // Real-time sync - no save/cancel needed
    textarea.addEventListener('input', () => {
        element.value = textarea.value;
        onFieldEdit(field);
    });

    // Simple shrink handler
    const closeModal = () => {
        document.body.removeChild(modal);
        document.body.style.overflow = 'auto';
    };

    shrinkBtn.addEventListener('click', closeModal);

    // Close on Escape
    const escapeHandler = (e) => {
        if (e.key === 'Escape') {
            closeModal();
            document.removeEventListener('keydown', escapeHandler);
        }
    };
    document.addEventListener('keydown', escapeHandler);
}