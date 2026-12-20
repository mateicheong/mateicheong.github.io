/* Homepage club map. Data comes from data/club_map.yaml via the club_map shortcode. */
(function () {
  "use strict";

  var STYLE_URL = "https://tiles.openfreemap.org/styles/dark";
  var BORDER_COLOUR = "#c9a76a";

  function el(tag, className, text) {
    var e = document.createElement(tag);
    if (className) e.className = className;
    if (text != null) e.textContent = text;
    return e;
  }

  function cardFor(club) {
    var card = el("div", "club-map__card");
    card.style.setProperty("--club-colour", club.colour);

    var head = el("div", "club-map__card-head");
    var logo = el("img");
    logo.src = "/images/clubs/" + club.logo;
    logo.alt = "";
    var titles = el("div");
    titles.appendChild(el("strong", "club-map__card-name", club.name));
    titles.appendChild(el("span", "club-map__card-city", club.city));
    head.appendChild(logo);
    head.appendChild(titles);

    var stadium = el("div", "club-map__card-stadium");
    stadium.appendChild(el("span", "club-map__card-label", "Stadium"));
    stadium.appendChild(el("span", "club-map__card-value", club.stadium + " (" + club.capacity + ")"));

    var link = el("a", "club-map__card-link", "Club page \u2192");
    link.href = club.url;

    card.appendChild(head);
    card.appendChild(stadium);
    card.appendChild(link);
    return card;
  }

  function init(canvas) {
    var clubs = JSON.parse(canvas.dataset.clubs || "[]");
    if (!clubs.length || !window.maplibregl) return;
    var wrap = canvas.parentElement;

    // Smallest box that contains every club: the map never zooms out further than this.
    var west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
    clubs.forEach(function (c) {
      west = Math.min(west, c.lng); east = Math.max(east, c.lng);
      south = Math.min(south, c.lat); north = Math.max(north, c.lat);
    });
    var clubBounds = [[west, south], [east, north]];

    var map = new maplibregl.Map({
      container: canvas,
      style: STYLE_URL,
      bounds: clubBounds,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-left");

    function fitToClubs() {
      map.setMaxBounds(null);
      map.setMinZoom(-2);
      var cam = map.cameraForBounds(clubBounds, { padding: { top: 30, bottom: 45, left: 40, right: 40 } });
      if (!cam) return;
      map.jumpTo(cam);
      map.setMinZoom(cam.zoom);
      map.setMaxBounds(map.getBounds());
    }
    fitToClubs();
    if (window.ResizeObserver) {
      new ResizeObserver(function () { map.resize(); fitToClubs(); }).observe(canvas);
    }

    // Wide maps: the card floats next to the club. Narrow maps (phones): a floating card
    // doesn't fit, so it shows as a panel across the top of the map instead.
    var NARROW = 520;
    var popup = null;
    var panel = el("div", "club-map__panel");
    panel.hidden = true;
    var panelClose = el("button", "club-map__panel-close", "\u00d7");
    panelClose.type = "button";
    panelClose.setAttribute("aria-label", "Close");
    panelClose.addEventListener("click", function () { panel.hidden = true; });
    wrap.appendChild(panel);

    function closeCards() {
      if (popup) { popup.remove(); popup = null; }
      panel.hidden = true;
    }

    function openCard(i) {
      var club = clubs[i];
      closeCards();
      if (canvas.clientWidth < NARROW) {
        panel.textContent = "";
        panel.style.setProperty("--club-colour", club.colour);
        panel.appendChild(cardFor(club));
        panel.appendChild(panelClose);
        panel.hidden = false;
        return;
      }
      popup = new maplibregl.Popup({ offset: 22, maxWidth: "290px", className: "club-map__popup" })
        .setLngLat([club.lng, club.lat])
        .setDOMContent(cardFor(club))
        .addTo(map);
      popup.getElement().style.setProperty("--club-colour", club.colour);
    }

    var zones = {
      type: "FeatureCollection",
      features: clubs.map(function (c, i) {
        return { type: "Feature", id: i, properties: { i: i, colour: c.colour }, geometry: { type: "Point", coordinates: [c.lng, c.lat] } };
      })
    };

    // On narrow screens, fold the credits behind the (i) button once the map has loaded,
    // so they don't cover the zoom buttons. Tapping (i) shows them again.
    map.once("idle", function () {
      if (canvas.clientWidth < 640) {
        var attrib = canvas.querySelector(".maplibregl-ctrl-attrib.maplibregl-compact");
        if (attrib) attrib.classList.remove("maplibregl-compact-show");
      }
    });

    map.on("load", function () {
      map.getStyle().layers.forEach(function (layer) {
        if (layer.type === "line" && layer.id.indexOf("boundary") !== -1) {
          try { map.setPaintProperty(layer.id, "line-color", BORDER_COLOUR); } catch (e) { /* ignore */ }
        }
      });
      map.addSource("club-zones", { type: "geojson", data: zones });
      map.addLayer({
        id: "club-zones",
        type: "circle",
        source: "club-zones",
        paint: {
          "circle-radius": ["interpolate", ["exponential", 2], ["zoom"], 5, 15.5, 7, 27, 9, 55, 11, 130, 14, 1000],
          "circle-color": ["get", "colour"],
          "circle-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 0.4, 0.22],
          "circle-stroke-color": ["get", "colour"],
          "circle-stroke-width": 1.5,
          "circle-stroke-opacity": 0.9
        }
      });
    });

    var hovered = null;
    map.on("click", "club-zones", function (e) { openCard(e.features[0].properties.i); });
    map.on("mousemove", "club-zones", function (e) {
      map.getCanvas().style.cursor = "pointer";
      var id = e.features[0].id;
      if (hovered !== null && hovered !== id) map.setFeatureState({ source: "club-zones", id: hovered }, { hover: false });
      hovered = id;
      map.setFeatureState({ source: "club-zones", id: id }, { hover: true });
    });
    map.on("mouseleave", "club-zones", function () {
      map.getCanvas().style.cursor = "";
      if (hovered !== null) map.setFeatureState({ source: "club-zones", id: hovered }, { hover: false });
      hovered = null;
    });

    clubs.forEach(function (c, i) {
      var marker = el("button", "club-map__marker");
      marker.type = "button";
      marker.setAttribute("aria-label", c.name);
      var img = el("img");
      img.src = "/images/clubs/" + c.logo;
      img.alt = "";
      marker.appendChild(img);
      marker.appendChild(el("span", null, c.name));
      marker.addEventListener("click", function (ev) { ev.stopPropagation(); openCard(i); });
      new maplibregl.Marker({ element: marker, anchor: "top", offset: [0, -11] }).setLngLat([c.lng, c.lat]).addTo(map);
    });

    // Bigger logos, then names, as you zoom in (keeps the Montréal area readable when zoomed out).
    function onZoom() {
      var z = map.getZoom();
      wrap.classList.toggle("club-map--mid", z >= 6);
      wrap.classList.toggle("club-map--near", z >= 7.6);
    }
    map.on("zoom", onZoom);
    onZoom();
  }

  function start() {
    document.querySelectorAll(".club-map__canvas").forEach(init);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
