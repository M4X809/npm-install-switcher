(() => {
	const STORAGE_KEY = "preferredPackageManager";

	// Supported package managers - using template literals as preferred
	const managers = {
		npm: (pkg) => `npm i ${pkg}`,
		yarn: (pkg) => `yarn add ${pkg}`,
		pnpm: (pkg) => `pnpm add ${pkg}`,
		bun: (pkg) => `bun add ${pkg}`,
		deno: (pkg) => `deno add npm:${pkg}`,
	};

	const managersDev = {
		npm: (pkg) => `npm i -D ${pkg}`,
		yarn: (pkg) => `yarn add -D ${pkg}`,
		pnpm: (pkg) => `pnpm add -D ${pkg}`,
		bun: (pkg) => `bun add -d ${pkg}`,
		deno: (pkg) => `deno add -D npm:${pkg}`,
	};

	// Cache DOM elements and state
	let cachedTarget = null;
	let cachedCodeEl = null;
	let observer = null;

	function getPackageName() {
		// Use cached element if available
		if (!cachedCodeEl) {
			cachedCodeEl = document.querySelector("p.flex-auto code");
		}
		if (!cachedCodeEl) return null;

		// Extract package name from "npm i @mantine/core"
		const text = cachedCodeEl.textContent.trim();
		const parts = text.split(" ");
		return parts[parts.length - 1];
	}

	// Copy text to clipboard
	async function copyToClipboard(text) {
		try {
			await navigator.clipboard.writeText(text);
			return true;
		} catch (_e) {
			// Fallback for older browsers
			const textArea = document.createElement("textarea");
			textArea.value = text;
			textArea.style.position = "fixed";
			textArea.style.left = "-999999px";
			textArea.style.top = "-999999px";
			document.body.appendChild(textArea);
			textArea.focus();
			textArea.select();
			const result = document.execCommand("copy");
			document.body.removeChild(textArea);
			return result;
		}
	}

	// Show check icon with fade animation
	function showCheckIcon(codeElement) {
		// Remove existing check icon if any
		const existingCheck =
			codeElement.parentElement.querySelector(".copy-check");
		if (existingCheck) {
			existingCheck.remove();
		}

		// Create check icon
		const checkIcon = document.createElement("span");
		checkIcon.className = "copy-check";
		checkIcon.innerHTML = "✓";
		checkIcon.style.cssText = `
			position: absolute;
			right: -20px;
			top: 50%;
			transform: translateY(-50%);
			color: #28a745;
			font-weight: bold;
			font-size: 14px;
			opacity: 0;
			transition: opacity 0.3s ease-in-out;
			pointer-events: none;
		`;

		// Add to container
		const container = codeElement.parentElement;
		container.style.position = "relative";
		container.appendChild(checkIcon);

		// Fade in
		setTimeout(() => {
			checkIcon.style.opacity = "1";
		}, 10);

		// Fade out and remove
		setTimeout(() => {
			checkIcon.style.opacity = "0";
			setTimeout(() => {
				if (checkIcon.parentElement) {
					checkIcon.remove();
				}
			}, 300);
		}, 1500);
	}

	function createDropdown(pkg, currentManager) {
		const container = document.createElement("div");
		container.className = "install-switcher";

		const select = document.createElement("select");

		// Build options more efficiently
		const fragment = document.createDocumentFragment();
		for (const key of Object.keys(managers)) {
			const option = document.createElement("option");
			option.value = key;
			option.textContent = key;
			if (key === currentManager) option.selected = true;
			fragment.appendChild(option);
		}
		select.appendChild(fragment);

		const code = document.createElement("code");
		code.textContent = managers[currentManager](pkg);
		code.style.cursor = "pointer";
		code.title = "Click to copy (Cmd/Ctrl+Click for dev dependency)";

		// Track meta key state and current manager
		let isMetaKeyPressed = false;
		let currentManagerState = currentManager;

		// Function to update preview based on meta key state
		function updatePreview() {
			code.textContent = isMetaKeyPressed
				? managersDev[currentManagerState](pkg)
				: managers[currentManagerState](pkg);
		}

		// Add keyboard event listeners for preview updates
		document.addEventListener("keydown", (event) => {
			if ((event.metaKey || event.ctrlKey) && !isMetaKeyPressed) {
				isMetaKeyPressed = true;
				updatePreview();
			}
		});

		document.addEventListener("keyup", (event) => {
			if (!event.metaKey && !event.ctrlKey && isMetaKeyPressed) {
				isMetaKeyPressed = false;
				updatePreview();
			}
		});

		// Add click handler for copying
		code.addEventListener("click", async (event) => {
			// Check if meta key (Cmd on Mac, Ctrl on Windows/Linux) is pressed
			const isDevDependency = event.metaKey || event.ctrlKey;

			// Choose the appropriate command based on meta key
			const commandText = isDevDependency
				? managersDev[currentManagerState](pkg)
				: managers[currentManagerState](pkg);

			const success = await copyToClipboard(commandText);
			if (success) {
				showCheckIcon(code);
			}
		});

		// Use more efficient event handling
		select.addEventListener("change", () => {
			const selected = select.value;
			localStorage.setItem(STORAGE_KEY, selected);
			currentManagerState = selected; // Update the current manager state
			updatePreview(); // Update the preview with the new manager
		});

		container.appendChild(select);
		container.appendChild(code);

		return container;
	}

	function init() {
		// Reset cached elements to force fresh lookup
		cachedTarget = null;
		cachedCodeEl = null;

		const pkg = getPackageName();
		if (!pkg) return;

		// Cache target element
		if (!cachedTarget) {
			cachedTarget = document.querySelector("p.flex-auto");
		}
		if (!cachedTarget) return;

		// Check if our dropdown already exists to prevent duplicates
		if (cachedTarget.querySelector(".install-switcher")) {
			return;
		}

		const preferred = localStorage.getItem(STORAGE_KEY) || "npm";

		// Clear old content more efficiently
		cachedTarget.innerHTML = "";

		// Insert dropdown + command
		const dropdown = createDropdown(pkg, preferred);
		cachedTarget.appendChild(dropdown);

		isInitialized = true;
	}

	// Use MutationObserver for better performance than setTimeout
	function setupObserver() {
		// Disconnect existing observer if any
		if (observer) {
			observer.disconnect();
		}

		observer = new MutationObserver((mutations) => {
			let shouldReinit = false;

			for (const mutation of mutations) {
				if (mutation.type === "childList") {
					// Check if our target was removed or if new content was added
					for (const node of mutation.removedNodes) {
						if (node.nodeType === Node.ELEMENT_NODE) {
							if (node?.querySelector(".install-switcher")) {
								shouldReinit = true;
								break;
							}
						}
					}

					for (const node of mutation.addedNodes) {
						if (node.nodeType === Node.ELEMENT_NODE) {
							if (node?.querySelector("p.flex-auto code")) {
								shouldReinit = true;
								break;
							}
						}
					}
				}
			}

			if (shouldReinit) {
				// Reset initialization flag to allow re-initialization
				isInitialized = false;
				// Try to initialize again
				setTimeout(() => {
					init();
				}, 100);
			}
		});

		observer.observe(document.body, {
			childList: true,
			subtree: true,
		});
	}

	// Initialize immediately if DOM is ready
	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", () => {
			init();
			setupObserver();
		});
	} else {
		// DOM is already ready
		init();
		setupObserver();
	}

	// Also listen for navigation events (for SPAs)
	window.addEventListener("popstate", () => {
		setTimeout(() => {
			isInitialized = false;
			init();
		}, 100);
	});

	// Listen for URL changes (for SPAs that don't trigger popstate)
	let currentUrl = location.href;
	const urlObserver = new MutationObserver(() => {
		if (location.href !== currentUrl) {
			currentUrl = location.href;
			setTimeout(() => {
				isInitialized = false;
				init();
			}, 100);
		}
	});

	urlObserver.observe(document.body, {
		childList: true,
		subtree: true,
	});

	// Additional route change detection methods
	let lastPathname = location.pathname;

	// Check for route changes periodically
	setInterval(() => {
		if (location.pathname !== lastPathname) {
			lastPathname = location.pathname;
			setTimeout(() => {
				isInitialized = false;
				init();
			}, 100);
		}
	}, 500);

	// Listen for pushstate/replacestate (for SPAs that modify history)
	const originalPushState = history.pushState;
	const originalReplaceState = history.replaceState;

	history.pushState = function (...args) {
		originalPushState.apply(this, args);
		setTimeout(() => {
			isInitialized = false;
			init();
		}, 100);
	};

	history.replaceState = function (...args) {
		originalReplaceState.apply(this, args);
		setTimeout(() => {
			isInitialized = false;
			init();
		}, 100);
	};

	// Listen for hash changes
	window.addEventListener("hashchange", () => {
		setTimeout(() => {
			isInitialized = false;
			init();
		}, 100);
	});
})();
